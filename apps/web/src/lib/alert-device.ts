import { Capacitor, registerPlugin } from "@capacitor/core";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { PATTERNS, type AlertDeps, type AlertPrefs } from "./alerts";
import { playChime } from "./chime";

/** The Android app's alert notices. Missing from app builds made before alerts were added. */
interface EtiAlertsPlugin {
  notify(options: { title: string; body: string; sound: boolean }): Promise<{ posted: boolean; reason?: string }>;
  preview(): Promise<{ played: boolean }>;
  status(): Promise<{ enabled: boolean }>;
}

const EtiAlerts = registerPlugin<EtiAlertsPlugin>("EtiAlerts");

/** True only where this build can post an alert while the phone is put away and play the chime. */
export function alertsNativeReady(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("EtiAlerts");
}

/**
 * Plays a buzz pattern. Android's web view honours navigator.vibrate with a pattern; where it does
 * not, one impact of matching strength stands in, so the strength still tells the alerts apart.
 */
export function vibratePattern(pattern: readonly number[]): void {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function" && navigator.vibrate([...pattern])) return;
  } catch {
    // Fall through to the haptics plugin.
  }
  const total = pattern.reduce((sum, ms, i) => (i % 2 === 0 ? sum + ms : sum), 0);
  const style = total >= 200 ? ImpactStyle.Heavy : total >= 60 ? ImpactStyle.Medium : ImpactStyle.Light;
  Haptics.impact({ style }).catch(() => undefined);
}

/**
 * App installs from before the native alerts have no notice to post, but the microphone service keeps
 * Etí's web code running while it listens with the screen off, so it can still buzz and chime itself.
 * True when either happened, so the alert counts as delivered and Live holds its readings.
 */
async function webAlert(prefs: AlertPrefs, sound: boolean): Promise<boolean> {
  let delivered = false;
  if (prefs.vibration) {
    vibratePattern(PATTERNS.urgent);
    delivered = true;
  }
  if (sound && (await playChime())) delivered = true;
  return delivered;
}

/** The phone's own parts for createAlerts. `hold` is supplied by Live, which owns the readings. */
export function deviceAlertDeps(prefs: () => AlertPrefs, hold: (untilMs: number) => void): AlertDeps {
  return {
    now: () => Date.now(),
    prefs,
    away: () => typeof document !== "undefined" && document.visibilityState === "hidden",
    vibrate: vibratePattern,
    async notify(notice) {
      if (!alertsNativeReady()) return webAlert(prefs(), notice.sound);
      try {
        return (await EtiAlerts.notify(notice)).posted;
      } catch {
        return false;
      }
    },
    hold,
  };
}

/** Settings' "Try it": the urgent buzz, and the chime too when the sound is on and this build has it. */
export async function previewAlert(prefs: AlertPrefs): Promise<"vibrated" | "played" | "nothing"> {
  let did: "vibrated" | "played" | "nothing" = "nothing";
  if (prefs.vibration) {
    vibratePattern(PATTERNS.urgent);
    did = "vibrated";
  }
  if (prefs.sound === "away") {
    if (alertsNativeReady()) {
      try {
        if ((await EtiAlerts.preview()).played) did = "played";
      } catch {
        // The buzz still went.
      }
    } else if (await playChime()) {
      did = "played";
    }
  }
  return did;
}

/** Whether Android will show Etí's notices; false when they were turned off for Etí. */
export async function alertNoticesEnabled(): Promise<boolean | null> {
  if (!alertsNativeReady()) return null;
  try {
    return (await EtiAlerts.status()).enabled;
  } catch {
    return null;
  }
}
