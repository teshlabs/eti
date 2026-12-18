package com.teshlabs.eti;

import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.AudioEffect;
import android.media.audiofx.AutomaticGainControl;
import android.media.audiofx.NoiseSuppressor;
import java.util.ArrayList;
import java.util.List;

/**
 * Finds out whether the phone is adding echo cancellation, noise suppression or auto gain to the
 * recording, turns off any that are on, and says what it found. Android lets a phone attach these
 * to a recording by default and documents asking each effect on the recording's session as the way
 * to learn its state, so this is what the phone itself reports, not a guess from the source name.
 *
 * Each stage is reported as "none" (the phone has no such effect), "off", "on" (still on after
 * asking it to stop) or "unknown" (the phone would not say).
 */
final class PhoneProcessing {
    /** Kept for the length of the recording: releasing an effect could hand it back to its default. */
    private final List<AudioEffect> held = new ArrayList<>();
    final String report;

    private PhoneProcessing(int session) {
        String aec = AcousticEchoCanceler.isAvailable() ? settle(createAec(session)) : "none";
        String ns = NoiseSuppressor.isAvailable() ? settle(createNs(session)) : "none";
        String agc = AutomaticGainControl.isAvailable() ? settle(createAgc(session)) : "none";
        report = "aec:" + aec + ";ns:" + ns + ";agc:" + agc;
    }

    static PhoneProcessing turnOff(int session) {
        return new PhoneProcessing(session);
    }

    void release() {
        for (AudioEffect effect : held) {
            try {
                effect.release();
            } catch (RuntimeException ignored) {
                // Already gone with the recording.
            }
        }
        held.clear();
    }

    private String settle(AudioEffect effect) {
        if (effect == null) return "unknown";
        held.add(effect);
        try {
            if (effect.getEnabled()) effect.setEnabled(false);
            // Read back rather than trusting the call: some phones refuse quietly.
            return effect.getEnabled() ? "on" : "off";
        } catch (RuntimeException e) {
            return "unknown";
        }
    }

    // create() returns null or throws on phones that list an effect but cannot attach it here.
    private static AudioEffect createAec(int session) {
        try {
            return AcousticEchoCanceler.create(session);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static AudioEffect createNs(int session) {
        try {
            return NoiseSuppressor.create(session);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static AudioEffect createAgc(int session) {
        try {
            return AutomaticGainControl.create(session);
        } catch (RuntimeException e) {
            return null;
        }
    }
}
