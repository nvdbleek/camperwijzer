package eu.bleeken.camperwijzer.geofence

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Log
import androidx.core.content.ContextCompat
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationServices
import org.json.JSONArray
import org.json.JSONObject

/**
 * Bewaart de geofence-configuratie (SharedPreferences) en registreert die bij Play Services.
 * Android vergeet geofences na een herstart of app-update; GeofenceReceiver roept dan register() opnieuw aan.
 */
object Geofences {
    private const val TAG = "CwGeofence"
    private const val PREFS = "camperwijzer_geofence"
    private const val KEY = "config"

    data class Region(val id: String, val lat: Double, val lng: Double, val radiusM: Float, val name: String)
    data class Config(val groupId: String, val tripId: String, val regions: List<Region>) {
        fun region(id: String) = regions.firstOrNull { it.id == id }
    }

    fun save(ctx: Context, cfg: Config) {
        val regions = JSONArray()
        cfg.regions.forEach {
            regions.put(JSONObject().put("id", it.id).put("lat", it.lat).put("lng", it.lng).put("radiusM", it.radiusM.toDouble()).put("name", it.name))
        }
        val json = JSONObject().put("groupId", cfg.groupId).put("tripId", cfg.tripId).put("regions", regions)
        prefs(ctx).edit().putString(KEY, json.toString()).apply()
    }

    fun load(ctx: Context): Config? {
        val raw = prefs(ctx).getString(KEY, null) ?: return null
        return try {
            val o = JSONObject(raw)
            val arr = o.getJSONArray("regions")
            val regions = (0 until arr.length()).map { i ->
                val r = arr.getJSONObject(i)
                Region(r.getString("id"), r.getDouble("lat"), r.getDouble("lng"), r.getDouble("radiusM").toFloat(), r.optString("name"))
            }
            Config(o.getString("groupId"), o.getString("tripId"), regions)
        } catch (e: Exception) {
            Log.w(TAG, "Ongeldige configuratie", e)
            null
        }
    }

    fun clear(ctx: Context) {
        prefs(ctx).edit().remove(KEY).apply()
        LocationServices.getGeofencingClient(ctx).removeGeofences(pendingIntent(ctx))
    }

    /** (Her)registreert alle bewaarde geofences; vervangt wat er stond. */
    fun register(ctx: Context, done: (Boolean, String?) -> Unit = { _, _ -> }) {
        val cfg = load(ctx)
        val client = LocationServices.getGeofencingClient(ctx)
        val pi = pendingIntent(ctx)
        if (cfg == null || cfg.regions.isEmpty()) {
            client.removeGeofences(pi).addOnCompleteListener { done(true, null) }
            return
        }
        if (!granted(ctx, Manifest.permission.ACCESS_FINE_LOCATION) ||
            (android.os.Build.VERSION.SDK_INT >= 29 && !granted(ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION))
        ) {
            // Configuratie blijft bewaard; na het toekennen registreert requestPermissions() alsnog.
            return done(false, ctx.getString(R.string.cw_geo_no_background_permission))
        }
        val fences = cfg.regions.take(100).map {
            Geofence.Builder()
                .setRequestId(it.id)
                .setCircularRegion(it.lat, it.lng, it.radiusM)
                .setExpirationDuration(Geofence.NEVER_EXPIRE)
                .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_ENTER or Geofence.GEOFENCE_TRANSITION_EXIT)
                .build()
        }
        // Geen initiële trigger: wie thuis de regio's instelt, krijgt geen "aangekomen bij thuis".
        val request = GeofencingRequest.Builder().setInitialTrigger(0).addGeofences(fences).build()
        try {
            client.removeGeofences(pi).continueWithTask { client.addGeofences(request, pi) }
                .addOnSuccessListener { Log.i(TAG, "${fences.size} geofences actief"); done(true, null) }
                .addOnFailureListener { Log.w(TAG, "Registreren mislukt", it); done(false, it.message) }
        } catch (e: SecurityException) {
            done(false, e.message)
        }
    }

    fun pendingIntent(ctx: Context): PendingIntent {
        val intent = Intent(ctx, GeofenceReceiver::class.java).setAction(GeofenceReceiver.ACTION_TRANSITION)
        // MUTABLE is verplicht: Play Services vult de intent met de overgang.
        return PendingIntent.getBroadcast(ctx, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE)
    }

    private fun granted(ctx: Context, p: String) = ContextCompat.checkSelfPermission(ctx, p) == PackageManager.PERMISSION_GRANTED
    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
