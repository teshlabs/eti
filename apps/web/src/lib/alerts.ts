/**
 * Live alerts: the few moments the app reaches for the volunteer instead of waiting to be looked
 * at. Built not to become a nuisance:
 *   - three strengths, and only urgent ones (feedback ringing, listening stopped, the microphone
 *     hearing nothing) ever reach a phone that is put away;
 *   - each kind of alert waits before it repeats, and two alerts are never back to back;
 *   - on screen it only ever vibrates; a sound plays only when the phone is put away, only for an
 *     urgent alert, and only if the volunteer turned the sound on in Settings (it is off at first);
 *   - Android's own silent and Do Not Disturb modes still apply to the sound;
 *   - while the phone's own sound plays, the readings are held, so Etí never measures itself.
 */

export type AlertLevel = "nudge" | "attention" | "urgent";
export type AlertSound = "off" | "away";

export interface AlertPrefs {
  vibration: boolean;
  sound: AlertSound;
}

export const DEFAULT_ALERT_PREFS: AlertPrefs = { vibration: true, sound: "off" };
const KEY = "eti.alerts";

export function readAlertPrefs(storage: Pick<Storage, "getItem">): AlertPrefs {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? "null") as Partial<AlertPrefs> | null;
    if (!raw || typeof raw !== "object") return { ...DEFAULT_ALERT_PREFS };
    return {
      vibration: typeof raw.vibration === "boolean" ? raw.vibration : DEFAULT_ALERT_PREFS.vibration,
      sound: raw.sound === "away" ? "away" : "off",
    };
  } catch {
    return { ...DEFAULT_ALERT_PREFS };
  }
}

export function writeAlertPrefs(storage: Pick<Storage, "setItem">, prefs: AlertPrefs): void {
  try {
    storage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // A full or blocked store only means the choice is not remembered.
  }
}

/** Buzz patterns in milliseconds, on and off. Short and soft for a nudge, longer for urgent. */
export const PATTERNS: Record<AlertLevel, readonly number[]> = {
  nudge: [20],
  attention: [40, 100, 40],
  urgent: [110, 90, 110, 90, 220],
};

/** Seconds before the same kind may alert again. Feedback can return, so urgent repeats sooner. */
export const REPEAT_SECONDS: Record<AlertLevel, number> = { nudge: 15, attention: 60, urgent: 20 };
/** Never two alerts closer than this, whatever their kind, unless the second is urgent. */
export const GAP_SECONDS = 4;
/** Readings are held this long after the phone's own alert sound starts: the sound and the slow meters' tail. */
export const HOLD_SECONDS = 2.5;

export interface AlertEvent {
  /** Which alert, so the same one is not repeated: "feedback", "stopped", "silent" and so on. */
  kind: string;
  level: AlertLevel;
  /** For the notice shown on a phone that is put away. */
  title: string;
  body: string;
}

export interface AlertDeps {
  /** Milliseconds. */
  now(): number;
  prefs(): AlertPrefs;
  /** True when the screen is off or another app is in front. */
  away(): boolean;
  vibrate(pattern: readonly number[]): void;
  /** Posts a notice on the phone. Resolves false where the app build cannot. */
  notify(notice: { title: string; body: string; sound: boolean }): Promise<boolean>;
  /** Tells Live to hold its readings until this time, in milliseconds. */
  hold(untilMs: number): void;
}

export type AlertOutcome = "vibrated" | "notified" | "skipped";

export function createAlerts(deps: AlertDeps): { raise(event: AlertEvent): Promise<AlertOutcome>; reset(): void } {
  const last = new Map<string, number>();
  let lastAny = -Infinity;

  return {
    async raise(event) {
      const now = deps.now();
      const prefs = deps.prefs();
      const since = (now - (last.get(event.kind) ?? -Infinity)) / 1000;
      if (since < REPEAT_SECONDS[event.level]) return "skipped";
      if (event.level !== "urgent" && (now - lastAny) / 1000 < GAP_SECONDS) return "skipped";

      if (deps.away()) {
        // A phone in a pocket hears only what cannot wait.
        if (event.level !== "urgent") return "skipped";
        const sound = prefs.sound === "away";
        if (!sound && !prefs.vibration) return "skipped";
        if (sound) deps.hold(now + HOLD_SECONDS * 1000);
        const posted = await deps.notify({ title: event.title, body: event.body, sound });
        if (!posted) return "skipped";
        last.set(event.kind, now);
        lastAny = now;
        return "notified";
      }

      if (!prefs.vibration) return "skipped";
      deps.vibrate(PATTERNS[event.level]);
      last.set(event.kind, now);
      lastAny = now;
      return "vibrated";
    },
    reset() {
      last.clear();
      lastAny = -Infinity;
    },
  };
}
