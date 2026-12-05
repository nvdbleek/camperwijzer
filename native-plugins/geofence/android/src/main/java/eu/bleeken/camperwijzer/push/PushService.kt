package eu.bleeken.camperwijzer.push

import android.app.ActivityManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import eu.bleeken.camperwijzer.geofence.R
import io.capawesome.capacitorjs.plugins.firebase.messaging.FirebaseMessagingPlugin

/**
 * Vervangt de MessagingService van @capacitor-firebase/messaging (zie AndroidManifest van de app).
 * De server stuurt data-only berichten (functions/src/send.ts). Is de app open, dan toont de web-app
 * een snackbar; anders bouwt deze service de melding zelf: tik → juiste scherm, "Klaar" → afvinken
 * zonder de app te openen (alleen bij een melding over één taak, zoals op het web).
 */
class PushService : FirebaseMessagingService() {
    companion object {
        private const val TAG = "CwPush"
        const val CHANNEL = "taken"
        const val ORIGIN = "https://camperwijzer.bleeken.eu"

        fun ensureChannel(ctx: Context) {
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "Taken en checklists", NotificationManager.IMPORTANCE_HIGH)
                    .apply { description = "Wat er nu te doen is: inpakken, vertrek, aankomst en herinneringen." },
            )
        }

        fun notificationId(tag: String?) = (tag ?: "camperwijzer").hashCode()

        /** Tik op de melding: app openen op `path` (de web-app krijgt de URL via App 'appUrlOpen'). */
        fun openIntent(ctx: Context, path: String, requestCode: Int): PendingIntent {
            val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)!!.apply {
                action = Intent.ACTION_VIEW
                data = Uri.parse(ORIGIN + (if (path.startsWith("/")) path else "/$path"))
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            return PendingIntent.getActivity(ctx, requestCode, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
    }

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        FirebaseMessagingPlugin.onNewToken(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        super.onMessageReceived(message)
        if (appInForeground()) {
            // De web-app toont het als snackbar (notificationReceived).
            FirebaseMessagingPlugin.onMessageReceived(message)
            return
        }
        val d = message.data
        val title = d["title"] ?: message.notification?.title ?: return
        show(title, d["body"] ?: message.notification?.body ?: "", d)
    }

    private fun appInForeground(): Boolean {
        val info = ActivityManager.RunningAppProcessInfo()
        ActivityManager.getMyMemoryState(info)
        return info.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
    }

    private fun show(title: String, body: String, d: Map<String, String>) {
        ensureChannel(this)
        val tag = d["tag"]
        val id = notificationId(tag)
        val urgent = d["urgent"] == "1"
        val path = d["url"] ?: "/"
        val b = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.cw_ic_notification)
            .setColor(0xFF1F5F8B.toInt())
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(openIntent(this, path, id))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(if (urgent) NotificationCompat.CATEGORY_ALARM else NotificationCompat.CATEGORY_REMINDER)

        val checkId = d["checkId"]
        val groupId = d["groupId"]
        val tripId = Regex("^/trips/([^/?#]+)").find(path)?.groupValues?.get(1)
        if (checkId != null && groupId != null && tripId != null) {
            b.addAction(0, "Klaar", PushActionReceiver.doneIntent(this, id, tag, groupId, tripId, checkId))
        }
        b.addAction(0, "Openen", openIntent(this, path, id + 1))

        try {
            NotificationManagerCompat.from(this).notify(tag, id, b.build())
        } catch (e: SecurityException) {
            Log.w(TAG, "Geen toestemming voor meldingen", e)
        }
    }
}
