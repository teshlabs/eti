import { MEL_BANDS, PATCH_FRAMES, PATCH_HOP_FRAMES, createMelFrontend } from "./frontend";
import { createResampler } from "./resample";
import { readEntries } from "./entry-rules";
import { createFusedReader, type LiveCalibration } from "./live-fusion";
import type { MlpHead } from "./head-mlp";
import type { InstrumentFrame } from "./instruments";
import { talkingDrumGlide, withPhysics } from "./physics";
import { readInstruments, scoreMoments, type InstrumentReading, type MomentScores } from "./interim";
import { createRhythmTracker, type RhythmFeatures } from "./rhythm";

/**
 * Layer 3, recognise. Takes the phone's samples at whatever rate it records, brings them to
 * 16 kHz, makes log-mel frames and, twice a second, one patch for YAMNet. The model itself is
 * behind `infer`, so the same code runs in the browser worker, in Node tests and in replay.
 */

export const CLASS_COUNT = 521;
export const EMBEDDING_SIZE = 1024;

export type Infer = (patches: Float32Array, count: number) => Promise<{ scores: Float32Array; embeddings: Float32Array }>;

export interface RecogFrame {
  /** Seconds of audio heard so far, at the end of this patch. */
  timeSeconds: number;
  /** One probability per YAMNet class. */
  scores: Float32Array;
  /** The 1024-number summary the trained heads will use. */
  embedding: Float32Array;
  features: RhythmFeatures;
  instruments: InstrumentReading[];
  /** The same reading through the church instrument contract (instruments.ts). New screens read this. */
  instrumentFrame: InstrumentFrame;
  moment: MomentScores;
  /** Milliseconds the model took for this patch. */
  inferMs: number;
}

export interface Recogniser {
  /** Feed samples at the input rate, any length. Results arrive through onFrame. */
  push(block: Float32Array): void;
  /** Wait until the patch being worked on, if any, is done. For tests and for the end of a replay. */
  settle(): Promise<void>;
  /** How many patches were skipped because the model was still busy with the one before. */
  dropped(): number;
  reset(): void;
}

export interface RecogniserOptions {
  inputRate: number;
  infer: Infer;
  onFrame: (frame: RecogFrame) => void;
  /** Called if the model throws; recognition carries on with the next patch. */
  onError?: (error: unknown) => void;
  /** Clock for timing, milliseconds. Defaults to Date.now. */
  now?: () => number;
  /**
   * What Etí Church Bench measured: thresholds, calibration and the trained head. With it the
   * instrument frame is the fused reading (rules, head, calibration, depth smoothing). Without it the
   * frame is the provisional rules reading, exactly as before.
   */
  calibration?: LiveCalibration;
  /** Round 3's trained head. Used only with a calibration; without it the round 2 reading runs unchanged. */
  head?: MlpHead;
  /**
   * The talking-drum glide cutoff measured on the bench (physics.ts). Null or absent switches the
   * physics check off and the frame is exactly the reading above.
   */
  physicsCutoff?: number | null;
}

const RATE = 16000;

export function createRecogniser(options: RecogniserOptions): Recogniser {
  const { infer, onFrame } = options;
  const now = options.now ?? Date.now;
  const resampler = createResampler(options.inputRate);
  const frontend = createMelFrontend();
  const rhythm = createRhythmTracker();
  const fused = options.calibration ? createFusedReader(options.calibration, 3, options.head ?? null) : null;

  const cutoff = options.physicsCutoff ?? null;
  // The audio behind the current patch, for the physics check. Kept only when the check is on.
  const heard = new Float32Array(cutoff === null ? 0 : Math.round((PATCH_FRAMES / 100) * RATE));
  let heardAt = 0;

  function window16k(): Float32Array {
    const out = new Float32Array(heard.length);
    const at = heardAt % heard.length;
    out.set(heard.subarray(at), 0);
    out.set(heard.subarray(0, at), heard.length - at);
    return out;
  }

  // The last PATCH_FRAMES frames, as a ring.
  const ring: Float32Array[] = Array.from({ length: PATCH_FRAMES }, () => new Float32Array(MEL_BANDS));
  let frames = 0;
  let busy: Promise<void> | null = null;
  let droppedCount = 0;

  function patch(): Float32Array {
    const out = new Float32Array(PATCH_FRAMES * MEL_BANDS);
    for (let i = 0; i < PATCH_FRAMES; i++) out.set(ring[(frames - PATCH_FRAMES + i) % PATCH_FRAMES] as Float32Array, i * MEL_BANDS);
    return out;
  }

  function run(input: Float32Array, timeSeconds: number, features: RhythmFeatures, audio: Float32Array | null): Promise<void> {
    const started = now();
    return infer(input, 1)
      .then(({ scores, embeddings }) => {
        const s = scores.slice(0, CLASS_COUNT);
        const instruments = readInstruments(s);
        const embedding = embeddings.slice(0, EMBEDDING_SIZE);
        const read = fused ? fused.read(s, embedding, timeSeconds) : readEntries(s, timeSeconds);
        const instrumentFrame = audio ? withPhysics(read, { talkingDrum: talkingDrumGlide(audio, RATE) }, cutoff) : read;
        onFrame({
          timeSeconds,
          scores: s,
          embedding,
          features,
          instruments,
          instrumentFrame,
          moment: scoreMoments(s, features),
          inferMs: now() - started,
        });
      })
      .catch((error: unknown) => options.onError?.(error))
      .finally(() => {
        busy = null;
      });
  }

  return {
    push(block) {
      const samples = resampler.push(block);
      if (heard.length) {
        for (let i = 0; i < samples.length; i++) heard[(heardAt + i) % heard.length] = samples[i] as number;
        heardAt += samples.length;
      }
      frontend.push(samples, (frame) => {
        ring[frames % PATCH_FRAMES]!.set(frame);
        rhythm.push(frame);
        frames++;
        if (frames >= PATCH_FRAMES && (frames - PATCH_FRAMES) % PATCH_HOP_FRAMES === 0) {
          // Real time comes first: if the model is behind, this patch is skipped, not queued.
          if (busy) droppedCount++;
          else busy = run(patch(), (frames + 1.5) / 100, rhythm.features(), heard.length ? window16k() : null);
        }
      });
    },
    async settle() {
      while (busy) await busy;
    },
    dropped: () => droppedCount,
    reset() {
      resampler.reset();
      frontend.reset();
      rhythm.reset();
      fused?.reset();
      frames = 0;
      droppedCount = 0;
      heard.fill(0);
      heardAt = 0;
    },
  };
}
