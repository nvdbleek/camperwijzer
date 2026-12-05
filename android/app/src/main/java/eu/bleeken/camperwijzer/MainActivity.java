package eu.bleeken.camperwijzer;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** Kanaal voor pushmeldingen van de server (functions/src/send.ts: ANDROID_CHANNEL). */
    static final String PUSH_CHANNEL = "taken";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(PUSH_CHANNEL, "Taken en checklists", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Wat er nu te doen is: inpakken, vertrek, aankomst en herinneringen.");
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }
}
