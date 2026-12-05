package eu.bleeken.camperwijzer.push

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationManagerCompat

/** "Klaar" op een melding: melding weg, en de taak wordt (zo nodig later, met netwerk) afgevinkt. */
class PushActionReceiver : BroadcastReceiver() {
    companion object {
        private const val ACTION_DONE = "eu.bleeken.camperwijzer.push.DONE"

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
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action != ACTION_DONE) return
        NotificationManagerCompat.from(ctx).cancel(intent.getStringExtra("tag"), intent.getIntExtra("notificationId", 0))
        CompleteWorker.enqueue(
            ctx,
            intent.getStringExtra("groupId") ?: return,
            intent.getStringExtra("tripId") ?: return,
            intent.getStringExtra("checkId") ?: return,
        )
    }
}
