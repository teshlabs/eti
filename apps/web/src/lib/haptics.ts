import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

/**
 * One small place for every haptic in the app, so the vocabulary stays the same everywhere. The
 * strength follows how much the touch matters, from least to most:
 *   selection tick: tabs, chips, rows, segments, steppers, switches;
 *   light impact:   ordinary and quiet buttons;
 *   medium impact:  the main action on a screen (Start listening, Save);
 *   heavy impact:   a button that deletes or cannot be undone;
 *   success, warning: when the engine confirms or rejects a fix;
 *   patterns:       Live alerts (see alerts.ts), which are the only buzzes the app starts itself.
 * Never on scroll. The volunteer can turn every buzz off in Settings. Haptics are a nicety, so a
 * device or browser with none (desktop web, tests) must not throw.
 */
export interface HapticDriver {
  selection(): Promise<void>;
  light(): Promise<void>;
  medium(): Promise<void>;
  heavy(): Promise<void>;
  success(): Promise<void>;
  warning(): Promise<void>;
}

const nativeDriver: HapticDriver = {
  selection: () => Haptics.selectionChanged(),
  light: () => Haptics.impact({ style: ImpactStyle.Light }),
  medium: () => Haptics.impact({ style: ImpactStyle.Medium }),
  heavy: () => Haptics.impact({ style: ImpactStyle.Heavy }),
  success: () => Haptics.notification({ type: NotificationType.Success }),
  warning: () => Haptics.notification({ type: NotificationType.Warning }),
};

let driver: HapticDriver = nativeDriver;
let enabled = true;

/** Settings' "Vibration" switch. Off silences every haptic and alert buzz. */
export function setHapticsEnabled(on: boolean): void {
  enabled = on;
}
export function hapticsEnabled(): boolean {
  return enabled;
}

/** Tests swap the driver; pass nothing to restore the real one. */
export function setHapticDriver(next?: HapticDriver): void {
  driver = next ?? nativeDriver;
}

const quiet = (run: () => Promise<void>): void => {
  if (!enabled) return;
  try {
    run().catch(() => undefined);
  } catch {
    // No vibration hardware: nothing to do.
  }
};

export const tick = (): void => quiet(() => driver.selection());
export const light = (): void => quiet(() => driver.light());
export const medium = (): void => quiet(() => driver.medium());
export const heavy = (): void => quiet(() => driver.heavy());

/** A button's touch, by how much it matters. */
export function forButton(variant: "act" | "primary" | "secondary" | "quiet" | "danger" | "danger-quiet"): void {
  if (variant === "danger") heavy();
  else if (variant === "primary" || variant === "act") medium();
  else light();
}
export const success = (): void => quiet(() => driver.success());
export const warning = (): void => quiet(() => driver.warning());

/** What the engine's verdict on a fix feels like: confirmed is a success, anything else a warning. */
export function forFixResult(result: "helped" | "no-change" | "worse" | "unclear" | undefined): void {
  if (result === undefined) return;
  if (result === "helped") success();
  else warning();
}

/**
 * Toggles feel the same everywhere without each one wiring itself: any press on a switch gets
 * the light impact. Returns a function that removes the listener.
 */
export function installToggleHaptics(target: Pick<Document, "addEventListener" | "removeEventListener">): () => void {
  const onClick = (event: Event): void => {
    const el = event.target as Element | null;
    if (el?.closest?.('[role="switch"]')) light();
  };
  target.addEventListener("click", onClick, true);
  return () => target.removeEventListener("click", onClick, true);
}
