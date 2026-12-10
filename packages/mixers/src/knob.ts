import type { EqBand, MixerProfile } from "./types";

/**
 * Turning dB into what a hand does. Analog EQ knobs sit at 12 o'clock when flat and sweep
 * a fixed angle either side; `spanDegrees` (270 on nearly every desk) is the whole sweep,
 * from about 7 o'clock to 5 o'clock.
 */

/** Hour on a clock face, 1 to 12, for an angle measured clockwise from 12 o'clock. */
export function clockHour(angleDegrees: number): number {
  // Round away from 12 so a fully turned knob reads 5 or 7 o'clock, as the printed marks do.
  const offset = angleDegrees / 30;
  const hour = 12 + Math.sign(offset) * Math.round(Math.abs(offset));
  const wrapped = ((hour % 12) + 12) % 12;
  return wrapped === 0 ? 12 : wrapped;
}

export function clockLabel(hour: number): string {
  return `${hour} o'clock`;
}

/**
 * Where an EQ knob points for a gain in dB, as a clock hour. The knob is assumed to start
 * flat, which is how a volunteer is told to leave it.
 */
export function eqKnobHour(band: EqBand, spanDegrees: number, gainDb: number): number {
  const [lo, hi] = band.gainRangeDb;
  const clamped = Math.max(lo, Math.min(hi, gainDb));
  // Half the sweep each side of centre; the cut side and boost side may be different sizes.
  const half = spanDegrees / 2;
  const angle = clamped >= 0 ? (clamped / hi) * half : (clamped / lo) * -half;
  return clockHour(angle);
}

/**
 * How far to turn an EQ knob from wherever it is now, for a gain change in dB. Needs no
 * assumption about where the knob starts, so it is the default way to say it.
 */
export function eqKnobTurn(band: EqBand, spanDegrees: number, gainDb: number): { direction: "left" | "right"; hours: number } {
  const [lo, hi] = band.gainRangeDb;
  const half = spanDegrees / 2;
  const angle = gainDb >= 0 ? (Math.min(gainDb, hi) / hi) * half : (Math.max(gainDb, lo) / lo) * half;
  return { direction: gainDb >= 0 ? "right" : "left", hours: Math.max(1, Math.round(angle / 30)) };
}

/** Degrees of knob travel per dB of gain on a control that spans `rangeDb` over the whole sweep. */
export function degreesPerDb(spanDegrees: number, rangeDb: number): number {
  return spanDegrees / rangeDb;
}

export interface EqChoice {
  band: EqBand;
  /** True when the band can be set to the wanted pitch. A fixed band only reaches its own pitch. */
  exact: boolean;
  /** How far, in octaves, the band's pitch is from the wanted one (0 for a sweepable band inside range). */
  octavesAway: number;
}

function octaves(a: number, b: number): number {
  return Math.abs(Math.log2(a / b));
}

/** Where each band usually sits on a desk, used only to break a tie between bands that sweep the same range. */
const NOMINAL_HZ: Record<string, number> = { low: 100, lomid: 400, mid: 1000, himid: 2500, high: 8000 };

/**
 * The band that best reaches a wanted pitch. A sweepable band that covers it wins; otherwise
 * the closest fixed band does, flagged as not exact so the sentence can say what it will
 * and will not do. A shelf is only chosen when the pitch is at or past its corner.
 */
export function pickEqBand(profile: MixerProfile, hz: number): EqChoice {
  let best: EqChoice | null = null;
  for (const band of profile.channelEq.bands) {
    const f = band.frequency;
    let away: number;
    let exact: boolean;
    if (f.mode === "sweep") {
      exact = hz >= f.minHz && hz <= f.maxHz;
      away = exact ? 0 : octaves(hz, hz < f.minHz ? f.minHz : f.maxHz);
      // Prefer a bell over a shelf for a pitch in the middle: a shelf moves everything above or below it.
      if (band.shape !== "bell") away += 0.25;
      // Several bands can sweep the same range; the one whose usual place is nearest the pitch is the one a
      // person would reach for, so the low mid band takes 300 Hz and the high mid band takes 3 kHz.
      away += 0.01 * octaves(hz, NOMINAL_HZ[band.id] ?? hz);
    } else {
      exact = false;
      away = octaves(hz, f.hz);
      // A shelf moves everything beyond its corner, so a bell wins when the two are equally far off.
      if (band.shape !== "bell") away += 0.1;
      if (band.shape === "shelf-low" && hz < f.hz) away = 0;
      if (band.shape === "shelf-high" && hz > f.hz) away = 0;
    }
    if (best === null || away < best.octavesAway) best = { band, exact, octavesAway: away };
  }
  if (best === null) throw new Error("A mixer profile has at least one EQ band");
  return best;
}
