package com.teshlabs.eti;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Urgent alerts for a phone that is put away: feedback ringing, listening stopped, the microphone
 * hearing nothing. Two channels, so the volunteer's choice is honoured without touching the phone's
 * settings: one plays Etí's soft chime, the other only vibrates. Both go through Android's own
 * notification rules, so silent mode and Do Not Disturb still apply.
 */
@CapacitorPlugin(name = "EtiAlerts")
public class EtiAlertsPlugin extends Plugin {
    // Channel settings cannot be changed once created, so a changed sound or pattern needs a new id.
    static final String CHANNEL_SOUND = "alerts-sound-1";
    static final String CHANNEL_QUIET = "alerts-quiet-1";
    static final int NOTIFICATION_ID = 7;
    static final long[] URGENT = {0, 110, 90, 110, 90, 220};

    private MediaPlayer player;

    @Override
    public void load() {
        makeChannels(getContext());
    }

    static Uri chime(Context context) {
        return Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/" + R.raw.eti_alert);
    }

    static void makeChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        AudioAttributes attributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        NotificationChannel sound = new NotificationChannel(CHANNEL_SOUND, "Urgent alerts with sound", NotificationManager.IMPORTANCE_HIGH);
        sound.setDescription("Feedback or a stopped microphone while the phone is put away, with Etí's soft chime.");
        sound.setSound(chime(context), attributes);
        sound.enableVibration(true);
        sound.setVibrationPattern(URGENT);
        manager.createNotificationChannel(sound);
        NotificationChannel quiet = new NotificationChannel(CHANNEL_QUIET, "Urgent alerts, vibrate only", NotificationManager.IMPORTANCE_HIGH);
        quiet.setDescription("Feedback or a stopped microphone while the phone is put away, without sound.");
        quiet.setSound(null, null);
        quiet.enableVibration(true);
        quiet.setVibrationPattern(URGENT);
        manager.createNotificationChannel(quiet);
    }

    /** Posts one alert, replacing the last, so a run of alerts never piles up in the shade. */
    @PluginMethod
    public void notify(PluginCall call) {
        String title = call.getString("title", "Etí");
        String body = call.getString("body", "");
        boolean sound = Boolean.TRUE.equals(call.getBoolean("sound", false));
        Context context = getContext();
        JSObject out = new JSObject();
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) {
            out.put("posted", false);
            out.put("reason", "notifications-off");
            call.resolve(out);
            return;
        }
        Intent open = new Intent(context, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(context, 2, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, sound ? CHANNEL_SOUND : CHANNEL_QUIET)
            .setSmallIcon(R.drawable.ic_stat_listening)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setAutoCancel(true)
            .setTimeoutAfter(5 * 60 * 1000)
            .setContentIntent(tap)
            .setVibrate(URGENT);
        // Before Android 8 the channel does not carry the sound, so the notice does.
        if (sound) builder.setSound(chime(context));
        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build());
            out.put("posted", true);
        } catch (SecurityException e) {
            out.put("posted", false);
            out.put("reason", "notifications-off");
        }
        call.resolve(out);
    }

    /** Plays the chime once on screen, from the Settings "Try it" button, at the notification volume. */
    @PluginMethod
    public void preview(PluginCall call) {
        Context context = getContext();
        try {
            if (player != null) player.release();
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            player.setDataSource(context, chime(context));
            player.setOnCompletionListener(MediaPlayer::release);
            player.prepare();
            player.start();
            JSObject out = new JSObject();
            out.put("played", true);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Could not play the alert sound.");
        }
    }

    /** Whether Android will show Etí's alerts at all; off when the volunteer turned notices off. */
    @PluginMethod
    public void status(PluginCall call) {
        JSObject out = new JSObject();
        out.put("enabled", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(out);
    }
}
