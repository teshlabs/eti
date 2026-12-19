/**
 * Speech transmission index by the modulation transfer function, from the room's decay and the
 * speech-to-noise ratio. This is the simplified calculation of IEC 60268-16: seven octave bands,
 * fourteen modulation frequencies, male speech weights. Auditory masking and the level-dependent
 * terms are left out, so the number is an estimate of what a listener in the seats hears, good to
 * about 0.05 against the full method for ordinary rooms.
 */

/** Octave band centres of the method. */
export const STI_BANDS = [125, 250, 500, 1000, 2000, 4000, 8000] as const;
/** Modulation frequencies in hertz: third-octave steps from 0.63 to 12.5. */
export const MODULATION_HZ = [0.63, 0.8, 1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8, 10, 12.5] as const;
const ALPHA = [0.085, 0.127, 0.23, 0.233, 0.309, 0.224, 0.173] as const;
const BETA = [0.085, 0.078, 0.065, 0.011, 0.047, 0.095] as const;

export interface StiInput {
  /** RT60 in seconds for each of the seven octave bands, 125 Hz to 8 kHz. */
  rt60Seconds: readonly number[];
  /** Speech level minus noise level in dB for each band, or one value for all. */
  snrDb: number | readonly number[];
}

/** Modulation depth left after a decaying room and steady noise, for one band and one modulation frequency. */
export function modulationDepth(rt60Seconds: number, snrDb: number, modulationHz: number): number {
  // An exponential decay of RT60 seconds has a time constant of RT60 / 13.8 (60 dB is 13.8 nepers of power).
  const reverb = rt60Seconds <= 0 ? 1 : 1 / Math.sqrt(1 + Math.pow((2 * Math.PI * modulationHz * rt60Seconds) / 13.8, 2));
  const noise = 1 / (1 + Math.pow(10, -snrDb / 10));
  return reverb * noise;
}

/** Transmission index for one depth: the apparent signal to noise ratio, limited to 15 dB either way, mapped to 0 to 1. */
export function transmissionIndex(m: number): number {
  const clamped = Math.min(1 - 1e-12, Math.max(1e-12, m));
  const apparent = 10 * Math.log10(clamped / (1 - clamped));
  return (Math.min(15, Math.max(-15, apparent)) + 15) / 30;
}

export function sti(input: StiInput): number {
  if (input.rt60Seconds.length !== STI_BANDS.length) throw new Error("sti needs seven octave bands, 125 Hz to 8 kHz");
  const mti = STI_BANDS.map((_, k) => {
    const snr = typeof input.snrDb === "number" ? input.snrDb : (input.snrDb[k] as number);
    let sum = 0;
    for (const f of MODULATION_HZ) sum += transmissionIndex(modulationDepth(input.rt60Seconds[k] as number, snr, f));
    return sum / MODULATION_HZ.length;
  });
  return stiFromIndices(mti);
}

/** The index from the modulation transfer index of each of the seven bands, with the male weights and the redundancy correction. */
export function stiFromIndices(mti: readonly number[]): number {
  if (mti.length !== STI_BANDS.length) throw new Error("sti needs seven octave bands, 125 Hz to 8 kHz");
  let total = 0;
  for (let k = 0; k < 7; k++) total += (ALPHA[k] as number) * (mti[k] as number);
  for (let k = 0; k < 6; k++) total -= (BETA[k] as number) * Math.sqrt((mti[k] as number) * (mti[k + 1] as number));
  return Math.min(1, Math.max(0, total));
}
