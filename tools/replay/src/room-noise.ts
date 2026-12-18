/**
 * Synthetic rooms with nothing musical in them, for checking that Etí does not hear instruments in
 * background noise. Each signal has a known answer: no instrument, no speech. Levels are in dB
 * relative to full scale (RMS), because the phone is not calibrated when these are checked.
 *
 * The generator model follows a small single-cylinder four-stroke petrol set at 3000 rpm: it fires
 * 25 times a second, so its sound is a 25 Hz comb of harmonics with a little speed wobble, plus
 * broadband exhaust noise, all low-passed because it is heard through walls from the next building.
 */

/** A small deterministic generator, so every run hears exactly the same noise. */
export function prng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}

function rms(x: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += (x[i] as number) * (x[i] as number);
  return Math.sqrt(sum / Math.max(1, x.length));
}

/** Scale a signal so its RMS sits at the given dBFS. Silence stays silence. */
export function atLevel(x: Float32Array, dbfs: number): Float32Array {
  const r = rms(x);
  if (r === 0) return x;
  const g = Math.pow(10, dbfs / 20) / r;
  for (let i = 0; i < x.length; i++) x[i] = (x[i] as number) * g;
  return x;
}

/** One-pole low-pass, enough to stand in for walls and distance. */
function lowPass(x: Float32Array, rate: number, hz: number): Float32Array {
  const a = Math.exp((-2 * Math.PI * hz) / rate);
  let y = 0;
  for (let i = 0; i < x.length; i++) {
    y = (1 - a) * (x[i] as number) + a * y;
    x[i] = y;
  }
  return x;
}

/** Pink noise by Paul Kellet's refined filter: about -3 dB an octave, like most room noise. */
export function pinkNoise(seconds: number, rate: number, dbfs: number, seed = 1): Float32Array {
  const n = Math.round(seconds * rate);
  const out = new Float32Array(n);
  const r = prng(seed);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = r();
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
    b6 = w * 0.115926;
  }
  return atLevel(out, dbfs);
}

export function silence(seconds: number, rate: number): Float32Array {
  return new Float32Array(Math.round(seconds * rate));
}

/** A distant small petrol generator: a 25 Hz firing comb with wobble, exhaust noise, heard through walls. */
export function generator(seconds: number, rate: number, dbfs: number, seed = 2, firingHz = 25): Float32Array {
  const n = Math.round(seconds * rate);
  const out = new Float32Array(n);
  const r = prng(seed);
  let phase = 0;
  let wobble = 0;
  for (let i = 0; i < n; i++) {
    // The governor hunts a little, so the speed drifts by about one percent.
    wobble = 0.9995 * wobble + 0.0005 * r();
    phase += (2 * Math.PI * firingHz * (1 + 0.4 * wobble)) / rate;
    let s = 0;
    for (let k = 1; k <= 40; k++) s += Math.sin(k * phase + k * k * 0.3) / Math.pow(k, 0.9);
    out[i] = s + 1.5 * r();
  }
  return atLevel(lowPass(lowPass(out, rate, 900), rate, 900), dbfs);
}

/** Mains hum through a cheap amplifier: 50 Hz and its harmonics, odd ones strongest. */
export function mainsHum(seconds: number, rate: number, dbfs: number, mainsHz = 50): Float32Array {
  const n = Math.round(seconds * rate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let s = 0;
    for (let k = 1; k <= 9; k++) s += (k % 2 ? 1 : 0.3) * Math.sin(2 * Math.PI * mainsHz * k * t) / k;
    out[i] = s;
  }
  return atLevel(out, dbfs);
}

/** A ceiling or standing fan: soft broadband air noise with a faint blade tone. */
export function fan(seconds: number, rate: number, dbfs: number, seed = 3): Float32Array {
  const air = lowPass(pinkNoise(seconds, rate, -20, seed), rate, 2500);
  for (let i = 0; i < air.length; i++) air[i] = (air[i] as number) + 0.02 * Math.sin((2 * Math.PI * 18 * i) / rate);
  return atLevel(air, dbfs);
}

export function mix(...parts: Float32Array[]): Float32Array {
  const n = Math.max(...parts.map((p) => p.length));
  const out = new Float32Array(n);
  for (const p of parts) for (let i = 0; i < p.length; i++) out[i] = (out[i] as number) + (p[i] as number);
  return out;
}

export interface RoomCase {
  name: string;
  samples: Float32Array;
}

/**
 * The quiet-room set the hearing check runs: what a phone hears in a still building at dawn, in an
 * empty hall with a fan on, or before service with a generator outside. None of it is music or speech.
 */
export function quietRooms(rate: number, seconds = 20): RoomCase[] {
  return [
    { name: "digital silence", samples: silence(seconds, rate) },
    { name: "still room, -70 dBFS", samples: pinkNoise(seconds, rate, -70, 11) },
    { name: "still room, -60 dBFS", samples: pinkNoise(seconds, rate, -60, 12) },
    { name: "room tone, -50 dBFS", samples: pinkNoise(seconds, rate, -50, 13) },
    { name: "distant generator, -55 dBFS", samples: mix(generator(seconds, rate, -55, 21), pinkNoise(seconds, rate, -68, 14)) },
    { name: "distant generator, -45 dBFS", samples: mix(generator(seconds, rate, -45, 22), pinkNoise(seconds, rate, -66, 15)) },
    { name: "near generator, -30 dBFS", samples: generator(seconds, rate, -30, 23) },
    { name: "generator at 30 Hz, -45 dBFS", samples: generator(seconds, rate, -45, 24, 30) },
    { name: "mains hum, -50 dBFS", samples: mix(mainsHum(seconds, rate, -50), pinkNoise(seconds, rate, -66, 16)) },
    { name: "fan, -45 dBFS", samples: fan(seconds, rate, -45, 31) },
    { name: "fan and generator, -40 dBFS", samples: mix(fan(seconds, rate, -44, 32), generator(seconds, rate, -46, 25)) },
  ];
}
