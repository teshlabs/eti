/**
 * How much the phone is moving, from the motion sensor the page can read without a new app install
 * (DeviceMotionEvent). The figure is the spread of the acceleration's size over the last second, in m/s²:
 * gravity alone is a steady 9.8, so a phone lying still or held still reads near 0, and carrying it or
 * knocking it moves the size. Listening quality reads it; nothing here touches the sound.
 */

export interface MotionWindow {
  /** Add one reading of acceleration including gravity, m/s², at a time in seconds. */
  add(timeSeconds: number, x: number, y: number, z: number): void;
  /** Standard deviation of the acceleration's size over the last second, or null with too few readings. */
  spread(): number | null;
  reset(): void;
}

const WINDOW_SECONDS = 1;
const MIN_READINGS = 5;

export function createMotionWindow(): MotionWindow {
  let readings: Array<[number, number]> = [];
  return {
    add(t, x, y, z) {
      readings.push([t, Math.sqrt(x * x + y * y + z * z)]);
      while (readings.length > 0 && (readings[0] as [number, number])[0] < t - WINDOW_SECONDS) readings.shift();
    },
    spread() {
      if (readings.length < MIN_READINGS) return null;
      const mean = readings.reduce((s, [, m]) => s + m, 0) / readings.length;
      return Math.sqrt(readings.reduce((s, [, m]) => s + (m - mean) ** 2, 0) / readings.length);
    },
    reset() {
      readings = [];
    },
  };
}

/** Listens to the motion sensor where the page has one. Returns a stop function; with no sensor it does nothing. */
export function watchMotion(target: { addEventListener: Window["addEventListener"]; removeEventListener: Window["removeEventListener"] } | null, window: MotionWindow, now: () => number): () => void {
  if (!target) return () => undefined;
  const onMotion = (e: Event): void => {
    const a = (e as DeviceMotionEvent).accelerationIncludingGravity;
    if (a && a.x !== null && a.y !== null && a.z !== null) window.add(now(), a.x, a.y, a.z);
  };
  target.addEventListener("devicemotion", onMotion);
  return () => target.removeEventListener("devicemotion", onMotion);
}
