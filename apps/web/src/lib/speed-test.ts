import { testing } from "@eti/dsp";
import { createAnalysisPipeline } from "@eti/engine";

export interface SpeedResult {
  sampleRate: number;
  /** Seconds of audio processed. */
  audioSeconds: number;
  /** Fraction of real time the measuring engine needed, 0.05 meaning 5%. */
  cost: number;
}

/** Plan section 11: the audio thread must use under 30% of its slice. */
export const BUDGET = 0.3;

/**
 * Time the whole measuring engine on synthetic noise, in 128-sample blocks as the audio
 * thread gets them. It runs on the page's own thread, because an AudioWorklet cannot
 * read a clock; the work is the same code, so the figure is a fair stand-in. A first
 * pass warms up the JIT and is thrown away.
 */
export async function runSpeedTest(sampleRate: number, seconds = 10): Promise<SpeedResult> {
  const noise = testing.pinkNoise({ sampleRate, durationSeconds: seconds, rms: 0.1 });
  const pass = async (): Promise<number> => {
    const pipeline = createAnalysisPipeline({ sampleRate });
    const started = performance.now();
    for (let i = 0; i < noise.length; i += 128) {
      pipeline.push(noise.subarray(i, i + 128));
      // Let the page breathe once a second of audio, so the test does not freeze the screen.
      if (i % sampleRate < 128) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    return performance.now() - started;
  };
  await pass();
  const elapsedMs = await pass();
  return { sampleRate, audioSeconds: seconds, cost: elapsedMs / 1000 / seconds };
}

export function describeSpeed(result: SpeedResult): string {
  const percent = Math.round(result.cost * 1000) / 10;
  const verdict = result.cost < BUDGET ? "Inside" : "Over";
  return `${percent}% of real time at ${result.sampleRate} Hz. ${verdict} the 30% budget.`;
}
