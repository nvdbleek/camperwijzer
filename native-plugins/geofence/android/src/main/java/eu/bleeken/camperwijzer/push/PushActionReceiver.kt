package eu.bleeken.camperwijzer.push

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationManagerCompat
import eu.bleeken.camperwijzer.geofence.R

/**
 * Knoppen op een melding, zonder de app te openen; het afvinken zelf doet CompleteWorker (zo nodig later,
 * met netwerk).
 * - "Klaar" (melding over één taak): melding weg.
 * - "✓ <taak>" (melding over meerdere taken): dezelfde melding (zelfde tag/id) komt terug met de overige
 *   taken; zijn er geen meer, dan gaat ze weg. De lijst zit in de extras van de knop.
 */
class PushActionReceiver : BroadcastReceiver() {
    companion object {
        private const val ACTION_DONE = "eu.bleeken.camperwijzer.push.DONE"
        private const val ACTION_TICK = "eu.bleeken.camperwijzer.push.TICK"
        private const val PREFIX = "push."

        fun doneIntent(ctx: Context, notificationId: Int, tag: String?, groupId: String, tripId: String, checkId: String): PendingIntent {
            val i = Intent(ctx, PushActionReceiver::class.java).apply {
                action = ACTION_DONE
                putExtra("notificationId", notificationId)
                putExtra("tag", tag)
                putExtra("groupId", groupId)
                putExtra("tripId", tripId)
                putExtra("checkId", checkId)
            }
            return PendingIntent.getBroadcast(ctx, notificationId + 2, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }

        /**
         * "✓ <taak>" voor `checkId` in een melding over meerdere taken. De request code is uniek per melding
         * en taak, zodat elke knop zijn eigen PendingIntent heeft (die na opnieuw tonen de nieuwe lijst krijgt).
         */
        fun tickIntent(ctx: Context, d: Map<String, String>, tripId: String, checkId: String): PendingIntent {
            val i = Intent(ctx, PushActionReceiver::class.java).apply {
                action = ACTION_TICK
                PushService.KEYS.forEach { k -> d[k]?.let { putExtra(PREFIX + k, it) } }
                putExtra("tripId", tripId)
                putExtra("checkId", checkId)
            }
            val requestCode = "${d["tag"]}|tick|$checkId".hashCode()
            return PendingIntent.getBroadcast(ctx, requestCode, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        when (intent.action) {
            ACTION_DONE -> {
                NotificationManagerCompat.from(ctx).cancel(intent.getStringExtra("tag"), intent.getIntExtra("notificationId", 0))
                CompleteWorker.enqueue(
                    ctx,
                    intent.getStringExtra("groupId") ?: return,
                    intent.getStringExtra("tripId") ?: return,
                    intent.getStringExtra("checkId") ?: return,
                )
            }
            ACTION_TICK -> tick(ctx, intent)
        }
    }

    private fun tick(ctx: Context, intent: Intent) {
        val d = PushService.KEYS.mapNotNull { k -> intent.getStringExtra(PREFIX + k)?.let { k to it } }.toMap(HashMap())
        val checkId = intent.getStringExtra("checkId") ?: return
        val tripId = intent.getStringExtra("tripId") ?: return
        val groupId = d["groupId"] ?: return
        CompleteWorker.enqueue(ctx, groupId, tripId, checkId)

        val tag = d["tag"]
        val remaining = PushService.parseChecks(d["checks"]).filter { it.id != checkId }
        val more = d["checksMore"]?.toIntOrNull() ?: 0
        if (remaining.isEmpty() && more == 0) {
            NotificationManagerCompat.from(ctx).cancel(tag, PushService.notificationId(tag))
            return
        }
        val left = remaining.size + more
        d["checks"] = PushService.checksJson(remaining)
        d["body"] = if (remaining.isNotEmpty()) {
            ctx.getString(R.string.cw_push_left_list, left, PushService.listText(ctx, remaining.map { it.text }, more))
        } else {
            ctx.getString(R.string.cw_push_left_open, left)
        }
        PushService.show(ctx, d, silent = true)
    }
}
