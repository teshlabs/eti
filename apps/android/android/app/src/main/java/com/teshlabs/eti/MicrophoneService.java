package com.teshlabs.eti;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Base64;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * Owns the microphone. It runs as a foreground service so Android keeps the app listening
 * when the screen locks or another app is in front, and shows the "Etí is listening"
 * notice so the volunteer can see that it is on.
 *
 * The sound is read as raw as the phone allows: the UNPROCESSED source first, because
 * phone noise control and gain control would change what the room really sounds like.
 */
public class MicrophoneService extends Service {

    /** Receives what the recording thread produces. Set by the plugin before the service starts. */
    public interface Sink {
        void onStarted(int sampleRate, String source, String processing);

        void onFailed(String message);

        void onAudio(String pcmBase64);

        void onStopped(String reason);
    }

    public static volatile Sink sink;

    // The measuring engine is tuned for these; 48 kHz is supported on every phone Etí targets.
    private static final int SAMPLE_RATE = 48000;
    // 100 ms of audio per chunk matches the web side's frame rate.
    private static final int CHUNK_SAMPLES = SAMPLE_RATE / 10;
    private static final String CHANNEL_ID = "listening";
    private static final int NOTIFICATION_ID = 1;
    /** Sent by the Stop button on the notice. */
    public static final String ACTION_STOP = "com.teshlabs.eti.STOP";
    /** The reason the web side is told when the volunteer stopped listening from the notice, so it can end the service the same way its own Stop button does. */
    public static final String REASON_STOP_ACTION = "stop-action";

    private volatile String stopReason = "stopped";

    private volatile boolean running;
    private Thread worker;
    private PowerManager.WakeLock wakeLock;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            // The volunteer pressed Stop on the notice. The recording thread ends, tells the app and stops the service.
            stopReason = REASON_STOP_ACTION;
            if (running) {
                running = false;
            } else {
                stopSelf();
            }
            return START_NOT_STICKY;
        }
        if (running) return START_NOT_STICKY;
        showNotification();
        running = true;
        PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (power != null) {
            wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "eti:listening");
            wakeLock.setReferenceCounted(false);
            wakeLock.acquire();
        }
        worker = new Thread(this::record, "eti-capture");
        worker.start();
        // Not sticky: restarting without the app on screen would break the Android 14 rule for
        // starting a microphone service, and the volunteer should see when listening stops.
        return START_NOT_STICKY;
    }

    private void showNotification() {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager != null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Listening", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Shown while Etí is listening to the room.");
            manager.createNotificationChannel(channel);
        }
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Intent stopIntent = new Intent(this, MicrophoneService.class).setAction(ACTION_STOP);
        PendingIntent stop = PendingIntent.getService(this, 1, stopIntent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_listening)
            .setContentTitle("Etí is listening")
            .setContentText("Tap to open the app.")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(tap)
            .addAction(0, "Stop", stop)
            .build();
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : 0;
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type);
    }

    /** Whether the phone says it can give the unprocessed source. Asking first avoids a silent fallback inside the framework. */
    private boolean unprocessedSupported() {
        AudioManager audio = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (audio == null) return false;
        return "true".equals(audio.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED));
    }

    @SuppressWarnings("MissingPermission")
    private AudioRecord open(int source, int bufferBytes) {
        try {
            AudioRecord record = new AudioRecord.Builder()
                .setAudioSource(source)
                .setAudioFormat(
                    new AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(SAMPLE_RATE)
                        .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                        .build()
                )
                .setBufferSizeInBytes(bufferBytes)
                .build();
            if (record.getState() == AudioRecord.STATE_INITIALIZED) return record;
            record.release();
        } catch (RuntimeException ignored) {
            // Fall through to the next source.
        }
        return null;
    }

    private void record() {
        int minBytes = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        // Room for a few chunks so a busy moment on the phone does not drop samples.
        int bufferBytes = Math.max(minBytes, CHUNK_SAMPLES * 2 * 4);

        AudioRecord record = null;
        String name = "mic";
        if (unprocessedSupported()) {
            record = open(MediaRecorder.AudioSource.UNPROCESSED, bufferBytes);
            if (record != null) name = "unprocessed";
        }
        if (record == null) {
            record = open(MediaRecorder.AudioSource.VOICE_RECOGNITION, bufferBytes);
            if (record != null) name = "voice-recognition";
        }
        if (record == null) {
            record = open(MediaRecorder.AudioSource.MIC, bufferBytes);
            name = "mic";
        }
        Sink first = sink;
        if (record == null) {
            if (first != null) first.onFailed("The microphone could not be opened.");
            stopSelf();
            return;
        }

        String reason = stopReason;
        PhoneProcessing processing = null;
        try {
            // Asked before recording starts, so any effect the phone attached is off from the first sample.
            processing = PhoneProcessing.turnOff(record.getAudioSessionId());
            record.startRecording();
            if (record.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                if (first != null) first.onFailed("Another app is using the microphone.");
                return;
            }
            if (first != null) first.onStarted(record.getSampleRate(), name, processing == null ? "" : processing.report);

            short[] samples = new short[CHUNK_SAMPLES];
            byte[] bytes = new byte[CHUNK_SAMPLES * 2];
            while (running) {
                int got = 0;
                // read() may return fewer samples than asked, so fill a whole chunk.
                while (got < CHUNK_SAMPLES && running) {
                    int n = record.read(samples, got, CHUNK_SAMPLES - got);
                    if (n < 0) {
                        reason = "The microphone stopped delivering sound.";
                        running = false;
                        break;
                    }
                    got += n;
                }
                if (got < CHUNK_SAMPLES) break;
                // Little-endian written out by hand so the web side never depends on the phone's byte order.
                for (int i = 0; i < CHUNK_SAMPLES; i++) {
                    bytes[2 * i] = (byte) (samples[i] & 0xff);
                    bytes[2 * i + 1] = (byte) ((samples[i] >> 8) & 0xff);
                }
                Sink sinkNow = sink;
                if (sinkNow != null) sinkNow.onAudio(Base64.encodeToString(bytes, Base64.NO_WRAP));
            }
        } finally {
            try {
                record.stop();
            } catch (IllegalStateException ignored) {
                // Already stopped.
            }
            if (processing != null) processing.release();
            record.release();
            Sink last = sink;
            // The reason is read now, not when recording began, so a Stop pressed in between is reported.
            if (REASON_STOP_ACTION.equals(stopReason)) reason = REASON_STOP_ACTION;
            if (last != null) last.onStopped(reason);
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
