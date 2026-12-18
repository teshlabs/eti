/**
 * Etí's alert chime, made in the web code so app installs from before the native alerts can still
 * sound it. The same recipe as apps/android/scripts/make-alert-chime.py, so both builds sound alike:
 * G5 then C6 a fourth above, a marimba-like attack, peak at -14 dBFS so the phone's media volume,
 * not the file, decides how loud it is.
 */

export const CHIME_SECONDS = 1.25;
const PEAK_DB = -14;

function addNote(out: Float32Array, rate: number, freq: number, start: number, length: number): void {
  const first = Math.round(start * rate);
  const count = Math.min(Math.round(length * rate), out.length - first);
  for (let i = 0; i < count; i++) {
    const t = i / rate;
    const body = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 4.5);
    const bright = 0.25 * Math.sin(2 * Math.PI * freq * 3.93 * t) * Math.exp(-t * 28);
    // A 6 ms rise so the start does not click.
    const rise = Math.min(1, t / 0.006);
    out[first + i] = (out[first + i] ?? 0) + rise * (body + bright);
  }
}

/** The chime at any sample rate, so it plays at the phone's own rate with no resampling. */
export function chimeSamples(rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round(CHIME_SECONDS * rate));
  addNote(out, rate, 784, 0, 0.85);
  addNote(out, rate, 1046.5, 0.16, 1.05);
  const fade = Math.round(0.12 * rate);
  for (let k = 0; k < fade; k++) {
    const j = out.length - fade + k;
    out[j] = (out[j] ?? 0) * (1 - k / fade);
  }
  let peak = 0;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  const gain = 10 ** (PEAK_DB / 20) / peak;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) * gain;
  return out;
}

let context: AudioContext | null = null;

/**
 * Opens the audio output while the person is touching the screen, so a chime later, with the phone
 * put away, is allowed to play. Safe to call often.
 */
export function primeChime(): void {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
  } catch {
    // No Web Audio here; the alert still buzzes.
  }
}

/** Plays the chime once. False when this device has no way to play it right now. */
export async function playChime(): Promise<boolean> {
  try {
    primeChime();
    if (!context) return false;
    if (context.state !== "running") await context.resume();
    if (context.state !== "running") return false;
    const samples = chimeSamples(context.sampleRate);
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.copyToChannel(samples, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start();
    return true;
  } catch {
    return false;
  }
}
