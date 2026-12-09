import { writeFileSync } from "node:fs";
import { testing } from "@eti/dsp";
import { writeWav16 } from "./wav";

// Quiet pink noise, then a tone that starts ringing at 2 s, so a replay shows a level
// change at a known time.
const SR = 48000;
const out = process.argv[2] ?? "test.wav";
const noise = testing.pinkNoise({ sampleRate: SR, durationSeconds: 4, rms: 0.05 });
const ring = testing.feedbackTone({
  sampleRate: SR,
  durationSeconds: 2,
  frequency: 1000,
  growthDbPerSecond: 20,
  startAmplitude: 0.01,
  ceilingAmplitude: 0.5,
});
for (let i = 0; i < ring.length; i++) noise[SR * 2 + i] = (noise[SR * 2 + i] ?? 0) + (ring[i] ?? 0);
writeFileSync(out, writeWav16(noise, SR));
console.log(`Wrote ${out}`);
