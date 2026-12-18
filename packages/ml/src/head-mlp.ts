/**
 * The round 3 instrument head: a small two-layer network over the ear's embedding plus the mean of
 * the previous few embeddings (about two seconds of what came before, as a player's ear has), trained
 * and calibrated on Etí Church Bench by training/scripts/evaluate_bench.py and exported by
 * training/scripts/export_head.py. Pure arithmetic, so it runs in the worker, in Node tests and in
 * replay. The weights travel as little-endian float16 in one binary file; the shapes and the
 * per-entry calibration travel in JSON beside it.
 */

export interface MlpHeadMeta {
  format: "eti-mlp-head";
  version: 1;
  /** Which ear made the embeddings, for example "yamnet". A head is useless with another ear. */
  ear: string;
  ids: string[];
  /** Embedding size of one hop. The network's input is twice this: the hop and the context mean. */
  embedding: number;
  hidden: number;
  /** How many previous hops the context mean covers. */
  context: number;
  /** Platt scaling per id, fitted on the validation split: p = sigmoid(a * logit + b). */
  platt: Record<string, { a: number; b: number }>;
  /** Probability from which an id is claimed: the lowest with validation precision at the target. Null: never claimed. */
  thresholds: Record<string, number | null>;
  /** The talking-drum glide cutoff measured on the bench (physics.ts). Absent or null: the physics check is off. */
  physicsCutoff?: number | null;
  /** When true an entry is claimed only if its parent, when the head decides the parent, is claimed too (the bench's --consistent). */
  consistent?: boolean;
  /**
   * Entries the round 2 rules keep deciding, because on real recordings (OpenMIC selection clips) the
   * rules' reading was worth more than the head's. Absent: the head decides every entry it has.
   */
  rulesFor?: string[];
  /**
   * Round 4's music head only: the entries it decides when it runs beside the church head, chosen on
   * real-music selection clips by training/scripts/music_head.py. Every other entry keeps the reading
   * it had. Absent or empty: the head decides nothing, so loading it changes nothing.
   */
  takes?: string[];
}

export interface MlpHead {
  meta: MlpHeadMeta;
  mean: Float32Array;
  std: Float32Array;
  /** hidden x input, row-major. */
  w1: Float32Array;
  b1: Float32Array;
  /** ids x hidden, row-major. */
  w2: Float32Array;
  b2: Float32Array;
}

/** The order of the arrays in the binary file; export_head.py writes them in this order. */
export function mlpLayout(meta: MlpHeadMeta): Array<[keyof Omit<MlpHead, "meta">, number]> {
  const input = meta.embedding * 2;
  return [
    ["mean", input],
    ["std", input],
    ["w1", meta.hidden * input],
    ["b1", meta.hidden],
    ["w2", meta.ids.length * meta.hidden],
    ["b2", meta.ids.length],
  ];
}

/** IEEE half to single, by hand: DataView has no getFloat16 everywhere this runs. */
export function halfToFloat(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const exp = (h >> 10) & 0x1f;
  const frac = h & 0x3ff;
  if (exp === 0) return sign * 2 ** -14 * (frac / 1024);
  if (exp === 31) return frac ? Number.NaN : sign * Number.POSITIVE_INFINITY;
  return sign * 2 ** (exp - 15) * (1 + frac / 1024);
}

/** Reads the binary weights against the JSON shapes. Throws on any mismatch, so a wrong file is never used. */
export function parseMlpHead(meta: MlpHeadMeta, bytes: ArrayBuffer): MlpHead {
  if (meta.format !== "eti-mlp-head" || meta.version !== 1) throw new Error("not an Etí head");
  const layout = mlpLayout(meta);
  const total = layout.reduce((n, [, size]) => n + size, 0);
  if (bytes.byteLength !== total * 2) throw new Error(`head weights are ${bytes.byteLength} bytes, expected ${total * 2}`);
  const view = new DataView(bytes);
  const out: Partial<MlpHead> = { meta };
  let at = 0;
  for (const [name, size] of layout) {
    const arr = new Float32Array(size);
    for (let i = 0; i < size; i++) arr[i] = halfToFloat(view.getUint16((at + i) * 2, true));
    at += size;
    out[name] = arr;
  }
  return out as MlpHead;
}

const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));

/** Calibrated probability per id for one input (the hop and its context mean, side by side). */
export function mlpProbabilities(head: MlpHead, input: ArrayLike<number>): Record<string, number> {
  const { meta, mean, std, w1, b1, w2, b2 } = head;
  const d = meta.embedding * 2;
  const x = new Float32Array(d);
  for (let i = 0; i < d; i++) x[i] = ((input[i] ?? 0) - (mean[i] as number)) / (std[i] as number);
  const h = new Float32Array(meta.hidden);
  for (let j = 0; j < meta.hidden; j++) {
    let z = b1[j] as number;
    const row = j * d;
    for (let i = 0; i < d; i++) z += (w1[row + i] as number) * (x[i] as number);
    h[j] = z > 0 ? z : 0;
  }
  const out: Record<string, number> = {};
  for (let k = 0; k < meta.ids.length; k++) {
    let z = b2[k] as number;
    const row = k * meta.hidden;
    for (let j = 0; j < meta.hidden; j++) z += (w2[row + j] as number) * (h[j] as number);
    const id = meta.ids[k] as string;
    const p = meta.platt[id];
    out[id] = p ? sigmoid(p.a * z + p.b) : sigmoid(z);
  }
  return out;
}

/**
 * Keeps the last few embeddings and gives the network's input for each new hop: the hop itself and
 * the mean of the ones before it (the hop itself again when there are none yet), exactly as the
 * training script builds it.
 */
export function createContext(size: number, context: number) {
  const past: Float32Array[] = [];
  return {
    next(embedding: ArrayLike<number>): Float32Array {
      const out = new Float32Array(size * 2);
      for (let i = 0; i < size; i++) out[i] = embedding[i] ?? 0;
      if (past.length === 0) for (let i = 0; i < size; i++) out[size + i] = embedding[i] ?? 0;
      else {
        for (const e of past) for (let i = 0; i < size; i++) out[size + i] = (out[size + i] as number) + (e[i] as number);
        for (let i = 0; i < size; i++) out[size + i] = (out[size + i] as number) / past.length;
      }
      past.push(Float32Array.from({ length: size }, (_, i) => embedding[i] ?? 0));
      if (past.length > context) past.shift();
      return out;
    },
    reset(): void {
      past.length = 0;
    },
  };
}
