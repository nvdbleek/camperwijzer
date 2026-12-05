package eu.bleeken.camperwijzer.push

import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.google.android.gms.tasks.Tasks
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.SetOptions
import java.util.concurrent.TimeUnit

/**
 * Vinkt één taak af: groups/{g}/trips/{t}/checks/{checkId} ← { done, by, byName, at } (merge, zoals
 * setCheck in de web-app; een claim blijft staan). Met de native Firebase SDK, die via
 * @capacitor-firebase/authentication is ingelogd.
 */
class CompleteWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    companion object {
        private const val TAG = "CwPush"

        fun enqueue(ctx: Context, groupId: String, tripId: String, checkId: String) {
            val req = OneTimeWorkRequestBuilder<CompleteWorker>()
                .setInputData(workDataOf("groupId" to groupId, "tripId" to tripId, "checkId" to checkId, "at" to System.currentTimeMillis()))
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(ctx).enqueueUniqueWork("done:$groupId/$tripId/$checkId", ExistingWorkPolicy.KEEP, req)
        }
    }

    override fun doWork(): Result {
        val d = inputData
        val user = FirebaseAuth.getInstance().currentUser
        if (user == null) {
            Log.w(TAG, "Niet ingelogd in de app; taak niet afgevinkt")
            return if (runAttemptCount < 5) Result.retry() else Result.failure()
        }
        val check = hashMapOf<String, Any>(
            "done" to true,
            "by" to user.uid,
            "at" to d.getLong("at", System.currentTimeMillis()),
        )
        user.displayName?.take(80)?.let { check["byName"] = it }
        return try {
            val ref = FirebaseFirestore.getInstance()
                .document("groups/${d.getString("groupId")}/trips/${d.getString("tripId")}/checks/${d.getString("checkId")}")
            Tasks.await(ref.set(check, SetOptions.merge()), 60, TimeUnit.SECONDS)
            Result.success()
        } catch (e: Exception) {
            Log.w(TAG, "Afvinken mislukt (poging ${runAttemptCount + 1})", e)
            if (runAttemptCount < 10) Result.retry() else Result.failure()
        }
    }
}
