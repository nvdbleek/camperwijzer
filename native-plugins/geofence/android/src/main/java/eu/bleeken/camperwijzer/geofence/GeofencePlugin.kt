package eu.bleeken.camperwijzer.geofence

import android.Manifest
import android.app.AlertDialog
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * JS-brug voor geofencing (zie js/index.d.ts voor de API).
 * Toestemmingen gaan in drie stappen, zoals Android dat eist:
 * voorgrondlocatie → achtergrondlocatie ("Altijd toestaan", met uitleg vooraf) → meldingen (13+).
 */
@CapacitorPlugin(
    name = "Geofence",
    permissions = [
        Permission(alias = "location", strings = [Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION]),
        Permission(alias = "background", strings = [Manifest.permission.ACCESS_BACKGROUND_LOCATION]),
        Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS]),
    ],
)
class GeofencePlugin : Plugin() {

    @PluginMethod
    override fun checkPermissions(call: PluginCall) = call.resolve(permissions())

    @PluginMethod
    override fun requestPermissions(call: PluginCall) {
        if (state("location") != "granted") {
            requestPermissionForAlias("location", call, "afterLocation")
        } else {
            afterLocation(call)
        }
    }

    @PermissionCallback
    private fun afterLocation(call: PluginCall) {
        if (state("location") != "granted") return call.resolve(permissions())
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || state("background") == "granted") return afterBackground(call)
        activity.runOnUiThread {
            AlertDialog.Builder(activity)
                .setTitle("Locatie: altijd toestaan")
                .setMessage(
                    "Camperwijzer merkt zo wanneer je thuis vertrekt of bij een stop aankomt, ook als de app dicht is, " +
                        "en zet dan de juiste checklist klaar. Kies in het volgende scherm \"Altijd toestaan\".\n\n" +
                        "Alleen aankomst en vertrek worden bewaard, geen locatiespoor.",
                )
                .setPositiveButton("Verder") { _, _ -> requestPermissionForAlias("background", call, "afterBackground") }
                .setNegativeButton("Niet nu") { _, _ -> afterBackground(call) }
                .setCancelable(false)
                .show()
        }
    }

    @PermissionCallback
    private fun afterBackground(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && state("notifications") != "granted") {
            requestPermissionForAlias("notifications", call, "afterNotifications")
        } else {
            afterNotifications(call)
        }
    }

    @PermissionCallback
    private fun afterNotifications(call: PluginCall) {
        // Pas nu mag registreren (achtergrondlocatie kan net zijn toegekend).
        Geofences.register(context)
        call.resolve(permissions())
    }

    @PluginMethod
    fun setRegions(call: PluginCall) {
        val groupId = call.getString("groupId") ?: return call.reject("groupId ontbreekt")
        val tripId = call.getString("tripId") ?: return call.reject("tripId ontbreekt")
        val arr = call.getArray("regions") ?: return call.reject("regions ontbreekt")
        val regions = (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Geofences.Region(o.getString("id"), o.getDouble("lat"), o.getDouble("lng"), o.optDouble("radiusM", 300.0).toFloat(), o.optString("name", ""))
        }
        Geofences.save(context, Geofences.Config(groupId, tripId, regions))
        Geofences.register(context) { ok, error ->
            if (ok) call.resolve(status()) else call.reject(error ?: "Geofences registreren mislukt", "REGISTER_FAILED")
        }
    }

    @PluginMethod
    fun clear(call: PluginCall) {
        Geofences.clear(context)
        call.resolve()
    }

    @PluginMethod
    fun getStatus(call: PluginCall) = call.resolve(status())

    /** Opent de app-instellingen (als een toestemming eerder is geweigerd, vraagt Android niet opnieuw). */
    @PluginMethod
    fun openSettings(call: PluginCall) {
        val intent = android.content.Intent(
            android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            android.net.Uri.fromParts("package", context.packageName, null),
        ).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
        activity.startActivity(intent)
        call.resolve()
    }

    private fun status(): JSObject {
        val cfg = Geofences.load(context)
        return permissions().apply {
            put("regions", cfg?.regions?.size ?: 0)
            put("groupId", cfg?.groupId)
            put("tripId", cfg?.tripId)
        }
    }

    private fun permissions() = JSObject().apply {
        val loc = state("location")
        put("location", loc)
        put("background", if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) loc else state("background"))
        put("notifications", if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) "granted" else state("notifications"))
    }

    private fun state(alias: String) = when (getPermissionState(alias)) {
        PermissionState.GRANTED -> "granted"
        PermissionState.DENIED -> "denied"
        else -> "prompt"
    }
}
