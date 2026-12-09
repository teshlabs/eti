import { createBandFilter } from "./band-filter";

/**
 * Sibilance: the harsh "sss" band (about 5 to 9 kHz) against the voice band (about
 * 300 Hz to 3 kHz). The ratio, not the absolute level, says whether voices are
 * piercing: a loud room has loud sibilance without being harsh. Levels are smoothed
 * with a half-second time constant so a single "t" does not flicker the reading.
 */

export interface SibilanceReading {
  /** Level in the 5 to 9 kHz band, dBFS. */
  sibilanceDb: number;
  /** Level in the 300 Hz to 3 kHz band, dBFS. */
  voiceDb: number;
  /**
   * Sibilance minus voice, dB. Null when the voice band is too quiet to compare
   * against (below -60 dBFS), so silence and hiss are not read as harshness.
   */
  ratioDb: number | null;
}

export interface SibilanceMeter {
  push(block: Float32Array): void;
  reading(): SibilanceReading;
  reset(): void;
}

const SIBILANCE_LOW_HZ = 5000;
const SIBILANCE_HIGH_HZ = 9000;
const VOICE_LOW_HZ = 300;
const VOICE_HIGH_HZ = 3000;
const SMOOTHING_SECONDS = 0.5;
const MIN_VOICE_DBFS = -60;
const FLOOR_DB = -140;

const toDb = (power: number): number => (power > 1e-14 ? 10 * Math.log10(power) : FLOOR_DB);

export function createSibilanceMeter(sampleRate: number): SibilanceMeter {
  if (!(sampleRate >= 24000)) throw new RangeError("sampleRate must be at least 24000 to see 9 kHz");
  const make = () => ({
    sib: createBandFilter(SIBILANCE_LOW_HZ, SIBILANCE_HIGH_HZ, sampleRate),
    voice: createBandFilter(VOICE_LOW_HZ, VOICE_HIGH_HZ, sampleRate),
  });
  let filters = make();
  let sibPower = 0;
  let voicePower = 0;
  let primed = false;
  // Per-sample one-pole smoothing of power.
  const alpha = 1 - Math.exp(-1 / (SMOOTHING_SECONDS * sampleRate));

  return {
    push(block) {
      for (let i = 0; i < block.length; i++) {
        const x = block[i] as number;
        const s = filters.sib.step(x);
        const v = filters.voice.step(x);
        if (primed) {
          sibPower += alpha * (s * s - sibPower);
          voicePower += alpha * (v * v - voicePower);
        } else {
          sibPower = s * s;
          voicePower = v * v;
          primed = true;
        }
      }
    },
    reading() {
      const sibilanceDb = toDb(sibPower);
      const voiceDb = toDb(voicePower);
      return { sibilanceDb, voiceDb, ratioDb: voiceDb < MIN_VOICE_DBFS ? null : sibilanceDb - voiceDb };
    },
    reset() {
      filters = make();
      sibPower = 0;
      voicePower = 0;
      primed = false;
    },
  };
}
