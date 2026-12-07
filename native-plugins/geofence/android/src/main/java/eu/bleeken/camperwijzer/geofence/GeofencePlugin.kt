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
                .setTitle(R.string.cw_geo_background_title)
                .setMessage(R.string.cw_geo_background_message)
                .setPositiveButton(R.string.cw_geo_continue) { _, _ -> requestPermissionForAlias("background", call, "afterBackground") }
                .setNegativeButton(R.string.cw_geo_not_now) { _, _ -> afterBackground(call) }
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
            if (ok) call.resolve(status()) else call.reject(error ?: context.getString(R.string.cw_geo_register_failed), "REGISTER_FAILED")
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

    /**
     * Opent een reisdocument (PDF/JPEG/PNG, base64) met de systeemviewer van Android ("Documenten bij de hand").
     * Het bestand staat alleen in de cache-map van de app (cw-docs, via de FileProvider van de app) en er staat
     * er hooguit één tegelijk; uitloggen wist de map (clearDocuments).
     */
    @PluginMethod
    fun openDocument(call: PluginCall) {
        val data = call.getString("data") ?: return call.reject("data ontbreekt")
        val mime = call.getString("mimeType") ?: return call.reject("mimeType ontbreekt")
        val ext = when (mime) {
            "application/pdf" -> "pdf"
            "image/jpeg" -> "jpg"
            "image/png" -> "png"
            else -> return call.reject("Bestandstype niet ondersteund", "UNSUPPORTED")
        }
        try {
            val dir = java.io.File(context.cacheDir, DOC_DIR)
            dir.deleteRecursively()
            dir.mkdirs()
            val file = java.io.File(dir, "document.$ext")
            file.writeBytes(android.util.Base64.decode(data, android.util.Base64.DEFAULT))
            val uri = androidx.core.content.FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
            val view = android.content.Intent(android.content.Intent.ACTION_VIEW)
                .setDataAndType(uri, mime)
                .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
            activity.startActivity(android.content.Intent.createChooser(view, null))
            call.resolve()
        } catch (e: android.content.ActivityNotFoundException) {
            call.reject("Geen app gevonden om dit document te openen", "NO_VIEWER")
        } catch (e: Exception) {
            call.reject("Document openen mislukt", "OPEN_FAILED")
        }
    }

    /** Wist de tijdelijke kopie van het laatst geopende document (bij uitloggen). */
    @PluginMethod
    fun clearDocuments(call: PluginCall) {
        java.io.File(context.cacheDir, DOC_DIR).deleteRecursively()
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

    private companion object {
        const val DOC_DIR = "cw-docs"
    }
}
