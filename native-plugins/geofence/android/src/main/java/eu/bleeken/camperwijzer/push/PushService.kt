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
import org.json.JSONArray
import org.json.JSONObject

/**
 * Vervangt de MessagingService van @capacitor-firebase/messaging (zie AndroidManifest van de app).
 * De server stuurt data-only berichten (functions/src/send.ts). Is de app open, dan toont de web-app
 * een snackbar; anders bouwt deze service de melding zelf: tik → juiste scherm, "Klaar" → afvinken
 * zonder de app te openen. Bij een melding over meerdere taken (veld `checks`) een lijst met de taken en
 * een knop "✓ <taak>" per taak (max. 3, de grens van Android); na een tik komt dezelfde melding terug met
 * de overige taken. De toestand zit in de extras van de PendingIntents, er is geen eigen opslag.
 */
class PushService : FirebaseMessagingService() {
    companion object {
        private const val TAG = "CwPush"
        const val CHANNEL = "taken"
        const val ORIGIN = "https://camperwijzer.bleeken.eu"

        /** Data-velden van een push die we in de PendingIntents meenemen om de melding opnieuw te bouwen. */
        val KEYS = listOf("title", "body", "url", "tag", "urgent", "checkId", "groupId", "checks", "checksMore")

        /** Android toont maximaal 3 knoppen. */
        private const val MAX_ACTIONS = 3
        private const val MAX_LINES = 6

        data class TaskCheck(val id: String, val text: String)

        /**
         * Maakt het kanaal aan of werkt naam en omschrijving bij (taal van het toestel, res/values-xx).
         * MainActivity maakt hetzelfde kanaal met dezelfde teksten.
         */
        fun ensureChannel(ctx: Context) {
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, ctx.getString(R.string.cw_push_channel_name), NotificationManager.IMPORTANCE_HIGH)
                    .apply { description = ctx.getString(R.string.cw_push_channel_description) },
            )
        }

        fun notificationId(tag: String?) = (tag ?: "camperwijzer").hashCode()

        /** `checks` = JSON [{"id": checkId, "t": tekst}]; kapotte of ontbrekende JSON → geen taken. */
        fun parseChecks(json: String?): List<TaskCheck> {
            if (json.isNullOrBlank()) return emptyList()
            return try {
                val a = JSONArray(json)
                (0 until a.length()).mapNotNull { i ->
                    val o = a.optJSONObject(i) ?: return@mapNotNull null
                    val id = o.optString("id")
                    if (id.isEmpty()) null else TaskCheck(id, o.optString("t"))
                }
            } catch (e: Exception) {
                emptyList()
            }
        }

        fun checksJson(list: List<TaskCheck>): String =
            JSONArray().apply { list.forEach { put(JSONObject().put("id", it.id).put("t", it.text)) } }.toString()

        fun tripIdOf(path: String): String? = Regex("^/trips/([^/?#]+)").find(path)?.groupValues?.get(1)

        /** "a · b · c en nog 2". */
        fun listText(ctx: Context, texts: List<String>, more: Int, max: Int = 3): String {
            val rest = texts.size - minOf(max, texts.size) + more
            val head = texts.take(max).joinToString(" · ")
            return if (rest > 0) "$head ${ctx.getString(R.string.cw_push_more, rest)}" else head
        }

        /** Tik op de melding: app openen op `path` (de web-app krijgt de URL via App 'appUrlOpen'). */
        fun openIntent(ctx: Context, path: String, requestCode: Int): PendingIntent {
            val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)!!.apply {
                action = Intent.ACTION_VIEW
                data = Uri.parse(ORIGIN + (if (path.startsWith("/")) path else "/$path"))
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            return PendingIntent.getActivity(ctx, requestCode, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }

        /**
         * Toont (of vervangt, zelfde tag/id) de melding voor data `d`. `silent` bij opnieuw tonen na een
         * afgevinkte taak: geen geluid of trilling meer.
         */
        fun show(ctx: Context, d: Map<String, String>, silent: Boolean = false) {
            ensureChannel(ctx)
            val title = d["title"] ?: return
            val body = d["body"] ?: ""
            val tag = d["tag"]
            val id = notificationId(tag)
            val urgent = d["urgent"] == "1"
            val path = d["url"] ?: "/"
            val b = NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.cw_ic_notification)
                .setColor(0xFF1F5F8B.toInt())
                .setContentTitle(title)
                .setContentText(body)
                .setContentIntent(openIntent(ctx, path, id))
                .setAutoCancel(true)
                .setSilent(silent)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(if (urgent) NotificationCompat.CATEGORY_ALARM else NotificationCompat.CATEGORY_REMINDER)

            val checkId = d["checkId"]
            val groupId = d["groupId"]
            val tripId = tripIdOf(path)
            val checks = if (checkId == null && groupId != null && tripId != null) parseChecks(d["checks"]) else emptyList()
            var actions = 0
            if (checks.isNotEmpty()) {
                // Meerdere taken: lijst + een knop per taak; tik op de melding zelf opent de lijst.
                val more = d["checksMore"]?.toIntOrNull() ?: 0
                val inbox = NotificationCompat.InboxStyle().setBigContentTitle(title)
                checks.take(MAX_LINES).forEach { inbox.addLine("• ${it.text}") }
                val rest = maxOf(0, checks.size - MAX_LINES) + more
                if (rest > 0) inbox.setSummaryText(ctx.getString(R.string.cw_push_more, rest))
                b.setStyle(inbox)
                checks.take(MAX_ACTIONS).forEach { c ->
                    b.addAction(0, ctx.getString(R.string.cw_push_tick, c.text), PushActionReceiver.tickIntent(ctx, d, tripId!!, c.id))
                    actions++
                }
            } else {
                b.setStyle(NotificationCompat.BigTextStyle().bigText(body))
                if (checkId != null && groupId != null && tripId != null) {
                    b.addAction(0, ctx.getString(R.string.cw_push_done), PushActionReceiver.doneIntent(ctx, id, tag, groupId, tripId, checkId))
                    actions++
                }
            }
            if (actions < MAX_ACTIONS) b.addAction(0, ctx.getString(R.string.cw_push_open), openIntent(ctx, path, id + 1))

            try {
                NotificationManagerCompat.from(ctx).notify(tag, id, b.build())
            } catch (e: SecurityException) {
                Log.w(TAG, "Geen toestemming voor meldingen", e)
            }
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
        val d = message.data.toMutableMap()
        d["title"] = d["title"] ?: message.notification?.title ?: return
        d["body"] = d["body"] ?: message.notification?.body ?: ""
        show(this, d)
    }

    private fun appInForeground(): Boolean {
        val info = ActivityManager.RunningAppProcessInfo()
        ActivityManager.getMyMemoryState(info)
        return info.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
    }
}
