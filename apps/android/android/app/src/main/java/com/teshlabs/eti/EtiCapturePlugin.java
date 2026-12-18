package com.teshlabs.eti;

import android.Manifest;
import android.content.Intent;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

/**
 * Bridge between the web code and the microphone service. The web side asks for
 * permission, starts listening and then receives "audio" events, about ten a second.
 * checkPermissions and requestPermissions come from the base class.
 */
@CapacitorPlugin(
    name = "EtiCapture",
    permissions = {
        @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone"),
        // Asked together so the "Etí is listening" notice can show; listening works without it.
        @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications")
    }
)
public class EtiCapturePlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            call.reject("Microphone permission is not granted");
            return;
        }
        // The service replies once the recording has really started, so the answer carries the
        // sample rate and source the phone actually gave, not the ones asked for.
        MicrophoneService.sink = new MicrophoneService.Sink() {
            @Override
            public void onStarted(int sampleRate, String source, String processing) {
                JSObject result = new JSObject();
                result.put("sampleRate", sampleRate);
                result.put("source", source);
                result.put("processing", processing);
                call.resolve(result);
            }

            @Override
            public void onFailed(String message) {
                call.reject(message);
            }

            @Override
            public void onAudio(String pcmBase64) {
                JSObject chunk = new JSObject();
                chunk.put("pcm", pcmBase64);
                notifyListeners("audio", chunk);
            }

            @Override
            public void onStopped(String reason) {
                JSObject info = new JSObject();
                info.put("reason", reason);
                notifyListeners("stopped", info);
            }
        };
        Intent intent = new Intent(getContext(), MicrophoneService.class);
        // Started from a tap while the app is on screen, which Android 14 requires for a microphone service.
        ContextCompat.startForegroundService(getContext(), intent);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        MicrophoneService.sink = null;
        getContext().stopService(new Intent(getContext(), MicrophoneService.class));
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        MicrophoneService.sink = null;
        getContext().stopService(new Intent(getContext(), MicrophoneService.class));
    }
}
