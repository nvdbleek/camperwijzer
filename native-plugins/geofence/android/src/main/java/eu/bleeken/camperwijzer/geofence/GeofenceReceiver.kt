package eu.bleeken.camperwijzer.geofence

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingEvent

/**
 * Ontvangt geofence-overgangen van Play Services, plus BOOT_COMPLETED / MY_PACKAGE_REPLACED
 * (dan worden de bewaarde geofences opnieuw geregistreerd).
 * Per overgang: direct een lokale melding, en een WorkManager-taak die het TripEvent naar Firestore schrijft.
 */
class GeofenceReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_TRANSITION = "eu.bleeken.camperwijzer.geofence.TRANSITION"
        private const val CHANNEL = "locatie"
        private const val TAG = "CwGeofence"
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> Geofences.register(ctx.applicationContext)
            ACTION_TRANSITION -> onTransition(ctx, intent)
        }
    }

    private fun onTransition(ctx: Context, intent: Intent) {
        val event = GeofencingEvent.fromIntent(intent) ?: return
        if (event.hasError()) {
            Log.w(TAG, "Geofence-fout ${event.errorCode}")
            return
        }
        val kind = when (event.geofenceTransition) {
            Geofence.GEOFENCE_TRANSITION_ENTER -> "enter"
            Geofence.GEOFENCE_TRANSITION_EXIT -> "exit"
            else -> return
        }
        val cfg = Geofences.load(ctx) ?: return
        val at = event.triggeringLocation?.time ?: System.currentTimeMillis()
        event.triggeringGeofences.orEmpty().forEach { fence ->
            val stopId = fence.requestId
            EventWorker.enqueue(ctx, cfg.groupId, cfg.tripId, stopId, kind, at)
            notify(ctx, cfg.tripId, stopId, kind, cfg.region(stopId)?.name)
        }
    }

    private fun notify(ctx: Context, tripId: String, stopId: String, kind: String, name: String?) {
        val nm = NotificationManagerCompat.from(ctx)
        if (!nm.areNotificationsEnabled()) return
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL, "Aankomst en vertrek", NotificationManager.IMPORTANCE_HIGH)
                .apply { description = "Melding bij aankomst bij of vertrek van thuis of een stop" },
        )
        val title = when {
            stopId == "home" && kind == "enter" -> "Weer thuis"
            stopId == "home" -> "Vertrokken van thuis"
            kind == "enter" -> "Aangekomen bij ${name?.ifBlank { null } ?: "de stop"}"
            else -> "Vertrokken van ${name?.ifBlank { null } ?: "de stop"}"
        }
        // Tik → app opent op /trips/{tripId}; de web-app krijgt de URL via App 'appUrlOpen' / getLaunchUrl().
        val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)!!.apply {
            action = Intent.ACTION_VIEW
            data = Uri.parse("https://camperwijzer.bleeken.eu/trips/${Uri.encode(tripId)}")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pi = PendingIntent.getActivity(ctx, (tripId + stopId + kind).hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.cw_ic_notification)
            .setColor(0xFF1F5F8B.toInt())
            .setContentTitle(title)
            .setContentText("Tik om de checklist te openen")
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        try {
            nm.notify((stopId + kind).hashCode(), n)
        } catch (e: SecurityException) {
            Log.w(TAG, "Geen toestemming voor meldingen", e)
        }
    }
}
