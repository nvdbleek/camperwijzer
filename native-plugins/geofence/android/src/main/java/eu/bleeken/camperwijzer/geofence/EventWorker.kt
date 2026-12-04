package eu.bleeken.camperwijzer.geofence

import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import java.util.concurrent.TimeUnit

/**
 * Schrijft één TripEvent naar groups/{groupId}/events/{docId} (DESIGN §10), met de native Firebase SDK.
 * De gebruiker is native ingelogd via @capacitor-firebase/authentication (skipNativeAuth = false).
 * Het document-id wordt bij de overgang gekozen, zodat een herhaalde poging hetzelfde document overschrijft.
 */
class EventWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    companion object {
        private const val TAG = "CwGeofence"

        fun enqueue(ctx: Context, groupId: String, tripId: String, stopId: String, kind: String, at: Long) {
            val docId = FirebaseFirestore.getInstance().collection("groups/$groupId/events").document().id
            val req = OneTimeWorkRequestBuilder<EventWorker>()
                .setInputData(workDataOf("groupId" to groupId, "tripId" to tripId, "stopId" to stopId, "kind" to kind, "at" to at, "docId" to docId))
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(ctx).enqueue(req)
        }
    }

    override fun doWork(): Result {
        val d = inputData
        val uid = FirebaseAuth.getInstance().currentUser?.uid
        if (uid == null) {
            Log.w(TAG, "Niet ingelogd in de app; gebeurtenis niet opgeslagen")
            return if (runAttemptCount < 5) Result.retry() else Result.failure()
        }
        val event = hashMapOf(
            "tripId" to d.getString("tripId"),
            "stopId" to d.getString("stopId"),
            "kind" to d.getString("kind"),
            "at" to d.getLong("at", System.currentTimeMillis()),
            "source" to "locatie",
            "by" to uid,
        )
        return try {
            val ref = FirebaseFirestore.getInstance().collection("groups/${d.getString("groupId")}/events").document(d.getString("docId")!!)
            Tasks.await(ref.set(event), 60, TimeUnit.SECONDS)
            Result.success()
        } catch (e: Exception) {
            Log.w(TAG, "Opslaan mislukt (poging ${runAttemptCount + 1})", e)
            if (runAttemptCount < 10) Result.retry() else Result.failure()
        }
    }
}
