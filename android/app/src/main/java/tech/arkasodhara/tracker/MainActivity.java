package tech.arkasodhara.tracker;

import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(GoogleSignInPlugin.class);
        super.onCreate(savedInstanceState);
        createNotificationChannel();
        EdgeToEdge.enable(this);
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;

        NotificationChannel channel = new NotificationChannel(
            "tracker-v2",
            "Tracker notifications",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Assignments, comments and status changes");
        channel.enableVibration(true);
        channel.enableLights(true);
        channel.setLightColor(0xFF60A5FA);
        channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);

        AudioAttributes audio = new AudioAttributes.Builder()
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .build();
        Uri sound = Uri.parse("android.resource://" + getPackageName() + "/raw/tracker_notification");
        channel.setSound(sound, audio);
        manager.createNotificationChannel(channel);
    }
}
