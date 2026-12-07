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
            // Naam en omschrijving in de taal van het toestel (res/values-xx van de geofence-plugin, net als
            // PushService). Bij elke start opnieuw, zodat een andere toesteltaal het kanaal ook hernoemt.
            NotificationChannel channel = new NotificationChannel(PUSH_CHANNEL,
                getString(eu.bleeken.camperwijzer.geofence.R.string.cw_push_channel_name), NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription(getString(eu.bleeken.camperwijzer.geofence.R.string.cw_push_channel_description));
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }
}
