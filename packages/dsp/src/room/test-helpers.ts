import { createCascade, lowpassSection } from "../biquad";

/** A speaker or room that cannot carry high pitches: the impulse response through a steep low-pass. */
export function createLowpassForTest(ir: Float32Array, cornerHz: number, sampleRate: number): Float32Array {
  const filter = createCascade([lowpassSection(cornerHz, sampleRate), lowpassSection(cornerHz, sampleRate), lowpassSection(cornerHz, sampleRate)]);
  const out = new Float32Array(ir.length);
  filter.process(ir, out);
  return out;
}
