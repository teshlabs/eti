import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

/**
 * One small place for every haptic in the app, so the vocabulary stays the same everywhere:
 * a selection tick for tabs, chips and setup changes; a light impact for toggles and primary
 * buttons; success and warning when the engine confirms or rejects a fix. Never on scroll.
 * Haptics are a nicety, so a device or browser with none (desktop web, tests) must not throw.
 */
export interface HapticDriver {
  selection(): Promise<void>;
  light(): Promise<void>;
  medium(): Promise<void>;
  success(): Promise<void>;
  warning(): Promise<void>;
}

const nativeDriver: HapticDriver = {
  selection: () => Haptics.selectionChanged(),
  light: () => Haptics.impact({ style: ImpactStyle.Light }),
  medium: () => Haptics.impact({ style: ImpactStyle.Medium }),
  success: () => Haptics.notification({ type: NotificationType.Success }),
  warning: () => Haptics.notification({ type: NotificationType.Warning }),
};

let driver: HapticDriver = nativeDriver;

/** Tests swap the driver; pass nothing to restore the real one. */
export function setHapticDriver(next?: HapticDriver): void {
  driver = next ?? nativeDriver;
}

const quiet = (run: () => Promise<void>): void => {
  try {
    run().catch(() => undefined);
  } catch {
    // No vibration hardware: nothing to do.
  }
};

export const tick = (): void => quiet(() => driver.selection());
export const light = (): void => quiet(() => driver.light());
export const medium = (): void => quiet(() => driver.medium());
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
