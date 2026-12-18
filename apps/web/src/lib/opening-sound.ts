/**
 * Etí's opening sound, made in code so it costs nothing to ship and plays at the phone's own rate.
 *
 * Two strokes, like a short name said with warmth: a soft first touch, then a fuller chord a quarter
 * second later that rings out. Everything sits between 290 Hz and 3 kHz, because a phone's own speaker
 * gives almost nothing below about 300 Hz, so a deep thump would be lost and only its rattle heard.
 * The chord is D major with the ninth (D, A, E, F#): open and bright without the sweetness of a plain
 * triad. Each note is a two-operator FM tone, the recipe of a soft electric piano, so the attack has a
 * gentle bell edge that fades into a round body. A rising breath of filtered noise leads into the
 * second stroke, and a small room tail lets it settle rather than stop.
 */

export const OPENING_SECONDS = 2.2;
/** When the second, fuller stroke lands; the opening animation lights the amber bar on it. */
export const OPENING_ACCENT_SECONDS = 0.26;
const PEAK_DB = -12;
const RENDER_RATE = 22050;

interface Stroke {
  freq: number;
  at: number;
  gain: number;
  decay: number;
}

const STROKES: Stroke[] = [
  // The first touch: A4 alone, short.
  { freq: 440, at: 0, gain: 0.5, decay: 0.32 },
  // The chord, spread over 75 ms from low to high so it opens out instead of landing as one block.
  { freq: 293.66, at: OPENING_ACCENT_SECONDS, gain: 0.9, decay: 1.35 },
  { freq: 440, at: OPENING_ACCENT_SECONDS + 0.025, gain: 0.7, decay: 1.25 },
  { freq: 659.25, at: OPENING_ACCENT_SECONDS + 0.05, gain: 0.45, decay: 1.1 },
  { freq: 739.99, at: OPENING_ACCENT_SECONDS + 0.075, gain: 0.4, decay: 1.0 },
];

function addStroke(out: Float32Array, rate: number, s: Stroke): void {
  const first = Math.round(s.at * rate);
  for (let i = 0; first + i < out.length; i++) {
    const t = i / rate;
    const env = Math.exp(-t / (s.decay / 4.6)) * Math.min(1, t / 0.004);
    if (env < 1e-5 && t > 0.01) break;
    // The modulation index starts high for the bell edge and falls fast, leaving the round body.
    const index = 1.6 * Math.exp(-t * 9) + 0.15;
    const mod = Math.sin(2 * Math.PI * s.freq * 2 * t) * index;
    out[first + i] = (out[first + i] ?? 0) + s.gain * env * Math.sin(2 * Math.PI * s.freq * t + mod);
  }
}

// A seeded generator, so the breath is the same on every phone and the tests can pin it.
function noise(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) / 4294967296) * 2 - 1;
  };
}

function addBreath(out: Float32Array, rate: number): void {
  const rnd = noise(0x5e71);
  const end = Math.round((OPENING_ACCENT_SECONDS + 0.04) * rate);
  // Two one-pole filters make a band of air around 1 to 3 kHz.
  const lowA = Math.exp((-2 * Math.PI * 3000) / rate);
  const highA = Math.exp((-2 * Math.PI * 900) / rate);
  let lp = 0;
  let hpLow = 0;
  for (let i = 0; i < end && i < out.length; i++) {
    const t = i / rate;
    lp = (1 - lowA) * rnd() + lowA * lp;
    hpLow = (1 - highA) * lp + highA * hpLow;
    const band = lp - hpLow;
    // Swells towards the chord, then gets out of its way.
    const rise = (t / (OPENING_ACCENT_SECONDS + 0.04)) ** 2;
    const tail = i > end - rate * 0.03 ? (end - i) / (rate * 0.03) : 1;
    out[i] = (out[i] ?? 0) + 0.35 * rise * tail * band;
  }
}

/**
 * A small room: four feedback combs into two all-passes (Schroeder), mixed in quietly. Linear time,
 * where a convolution with a recorded hall would cost seconds on a phone.
 */
function addRoom(dry: Float32Array, rate: number): Float32Array<ArrayBuffer> {
  const scale = rate / 44100;
  const combs = [1557, 1617, 1491, 1422].map((n) => Math.round(n * scale));
  const allpasses = [225, 556].map((n) => Math.round(n * scale));
  const wet = new Float32Array(dry.length);
  for (const delay of combs) {
    const buf = new Float32Array(delay);
    let k = 0;
    let damp = 0;
    for (let i = 0; i < dry.length; i++) {
      const y = buf[k] ?? 0;
      // Damping the highs in the loop makes the tail darker as it fades, like a real room.
      damp = 0.75 * y + 0.25 * damp;
      buf[k] = (dry[i] ?? 0) + 0.78 * damp;
      wet[i] = (wet[i] ?? 0) + y / combs.length;
      k = (k + 1) % delay;
    }
  }
  for (const delay of allpasses) {
    const buf = new Float32Array(delay);
    let k = 0;
    for (let i = 0; i < wet.length; i++) {
      const b = buf[k] ?? 0;
      const x = wet[i] ?? 0;
      buf[k] = x + 0.5 * b;
      wet[i] = b - 0.5 * x;
      k = (k + 1) % delay;
    }
  }
  const out = new Float32Array(dry.length);
  for (let i = 0; i < dry.length; i++) out[i] = (dry[i] ?? 0) + 0.28 * (wet[i] ?? 0);
  return out;
}

export function openingSamples(rate: number): Float32Array<ArrayBuffer> {
  const dry = new Float32Array(Math.round(OPENING_SECONDS * rate));
  addBreath(dry, rate);
  for (const s of STROKES) addStroke(dry, rate, s);
  const out = addRoom(dry, rate);
  const fade = Math.round(0.25 * rate);
  for (let k = 0; k < fade; k++) {
    const j = out.length - fade + k;
    out[j] = (out[j] ?? 0) * (1 - k / fade) ** 2;
  }
  let peak = 0;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  const gain = 10 ** (PEAK_DB / 20) / peak;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) * gain;
  return out;
}

export const OPENING_SOUND_KEY = "eti.openingSound";

/** On unless the person turned it off in Settings. */
export function openingSoundOn(storage: Pick<Storage, "getItem">): boolean {
  try {
    return storage.getItem(OPENING_SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setOpeningSound(storage: Pick<Storage, "setItem">, on: boolean): void {
  try {
    storage.setItem(OPENING_SOUND_KEY, on ? "on" : "off");
  } catch {
    // A blocked store keeps the default; the switch still shows the choice for this visit.
  }
}

/**
 * Plays the opening sound once. False where the sound output will not open without a tap (a browser
 * tab), so the animation runs silent instead of the sound turning up late.
 */
export async function playOpening(): Promise<boolean> {
  try {
    const context = new AudioContext();
    if (context.state !== "running") {
      await Promise.race([context.resume(), new Promise((r) => setTimeout(r, 120))]);
    }
    if (context.state !== "running") {
      void context.close();
      return false;
    }
    // Rendered at 22.05 kHz: everything in it sits under 5 kHz, and half the samples halves the wait
    // before the first note on a slow phone. The output resamples it.
    const samples = openingSamples(RENDER_RATE);
    const buffer = context.createBuffer(1, samples.length, RENDER_RATE);
    buffer.copyToChannel(samples, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.onended = () => void context.close();
    source.start();
    return true;
  } catch {
    return false;
  }
}
