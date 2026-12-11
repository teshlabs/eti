import type { EqBand, MixerProfile, SendBus } from "./types";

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

export type Reach = { reachable: false } | { reachable: true; fixability: number };

/** The most a band with unsourced sweep ranges is trusted: the ranges are a stand-in, not read from the maker. */
export const UNSOURCED_FIXABILITY_CAP = 0.6;

const SHELF_EDGE = Math.SQRT2;
/** log2 of an exact edge comes out a hair over; this keeps "at most 0.5 octave" true at 0.5. */
const EDGE = 1e-9;

function octaves(a: number, b: number): number {
  return Math.abs(Math.log2(a / b));
}

/**
 * Whether turning this band can change the pitch that is wrong, and how sure the volunteer can be of it.
 * A 3-band desk's bell or shelf at 15 dB of range acts over roughly an octave. Beyond that the move
 * changes the wrong sound and barely touches the right one, so a band that far away is not offered at
 * all: a boxy voice at 500 Hz must never be "fixed" with a 2.5 kHz MID knob, which would cut the
 * consonants and make the words harder to follow.
 */
export function bandReach(band: EqBand, hz: number, options: { rangesUnsourced?: boolean | undefined } = {}): Reach {
  const f = band.frequency;
  let fixability: number | null = null;
  if (f.mode === "sweep") {
    if (hz >= f.minHz && hz <= f.maxHz) fixability = 1;
    else if (octaves(hz, hz < f.minHz ? f.minHz : f.maxHz) <= 1 / 3 + EDGE) fixability = 0.8;
  } else if (band.shape === "bell") {
    const away = octaves(hz, f.hz);
    if (away <= 0.5 + EDGE) fixability = 0.85;
    else if (away <= 1 + EDGE) fixability = 0.6;
  } else if (band.shape === "shelf-low") {
    if (hz <= f.hz) fixability = 0.85;
    else if (hz <= f.hz * SHELF_EDGE + EDGE) fixability = 0.6;
  } else {
    if (hz >= f.hz) fixability = 0.85;
    else if (hz >= f.hz / SHELF_EDGE - EDGE) fixability = 0.6;
  }
  if (fixability === null) return { reachable: false };
  return { reachable: true, fixability: options.rangesUnsourced === true ? Math.min(fixability, UNSOURCED_FIXABILITY_CAP) : fixability };
}

export interface EqChoice {
  band: EqBand;
  /** True when the band can be set to the wanted pitch. A fixed band only reaches its own pitch. */
  exact: boolean;
  /** How far, in octaves, the band's pitch is from the wanted one (0 for a sweepable band inside range). */
  octavesAway: number;
  /** How sure the volunteer can be of the move, from the reach rule. */
  fixability: number;
}

/** Where each band usually sits on a desk, used only to break a tie between bands that sweep the same range. */
const NOMINAL_HZ: Record<string, number> = { low: 100, lomid: 400, mid: 1000, himid: 2500, high: 8000 };

/**
 * The EQ bands a channel has. With a strip layout, the strip that holds the channel number; for an
 * unknown channel, only the bands every strip has. Without a layout an analog desk may have a
 * stereo strip with no MID, so only its shelves are used until the MID is known to be on a mono
 * channel. A digital desk has one EQ on every input.
 */
export function eqBandsFor(profile: MixerProfile, channel?: number | null): EqBand[] {
  const strips = profile.strips;
  if (strips && strips.length > 0) {
    if (channel !== undefined && channel !== null) {
      const own = strips.find((s) => s.channels === "any" || (channel >= s.channels[0] && channel <= s.channels[1]));
      if (own) return own.bands;
    }
    const first = strips[0];
    if (!first) return profile.channelEq.bands;
    return first.bands.filter((b) => strips.every((s) => s.bands.some((o) => o.id === b.id)));
  }
  if (profile.kind === "analog") return profile.channelEq.bands.filter((b) => b.shape !== "bell");
  return profile.channelEq.bands;
}

/**
 * The reachable band with the highest fixability; a tie goes to the smaller distance in octaves,
 * then to a bell over a shelf, then to the band whose usual place is nearest. Null when no knob on
 * this channel reaches the pitch, so the engine moves on to the next fix instead of turning a
 * knob that does something else.
 */
export function pickEqBand(profile: MixerProfile, hz: number, channel?: number | null): EqChoice | null {
  let best: (EqChoice & { tie: number }) | null = null;
  for (const band of eqBandsFor(profile, channel)) {
    const reach = bandReach(band, hz, { rangesUnsourced: profile.rangesUnsourced });
    if (!reach.reachable) continue;
    const f = band.frequency;
    const exact = f.mode === "sweep" && hz >= f.minHz && hz <= f.maxHz;
    const away = f.mode === "sweep" ? (exact ? 0 : octaves(hz, hz < f.minHz ? f.minHz : f.maxHz)) : octaves(hz, f.hz);
    // Prefer a bell to a shelf: a shelf moves everything above or below it. Then the band a person
    // would reach for: the low mid band takes 300 Hz and the high mid band takes 3 kHz.
    const tie = (band.shape === "bell" ? 0 : 0.25) + 0.01 * octaves(hz, NOMINAL_HZ[band.id] ?? hz);
    const better =
      best === null ||
      reach.fixability > best.fixability + 1e-9 ||
      (Math.abs(reach.fixability - best.fixability) <= 1e-9 && (away < best.octavesAway - 1e-9 || (Math.abs(away - best.octavesAway) <= 1e-9 && tie < best.tie)));
    if (better) best = { band, exact, octavesAway: away, fixability: reach.fixability, tie };
  }
  if (best === null) return null;
  const { tie: _tie, ...choice } = best;
  void _tie;
  return choice;
}

/**
 * The sends that can feed stage monitors: an aux or a bus, never an effects send. Digital desks
 * list their monitor outputs as buses and analog desks as aux knobs.
 */
export function monitorSends(profile: MixerProfile): SendBus[] {
  return profile.sends.filter((s) => s.kind === "aux" || s.kind === "bus");
}
