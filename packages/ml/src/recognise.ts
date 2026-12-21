import { MEL_BANDS, PATCH_FRAMES, PATCH_HOP_FRAMES, createMelFrontend } from "./frontend";
import { createResampler } from "./resample";
import { readEntries } from "./entry-rules";
import { createFusedReader, type LiveCalibration } from "./live-fusion";
import type { MlpHead } from "./head-mlp";
import type { InstrumentFrame } from "./instruments";
import { talkingDrumGlide, withPhysics } from "./physics";
import { createDriveTracker } from "./drive";
import { readInstruments, scoreMoments, type InstrumentReading, type MomentScores } from "./interim";
import { createRhythmTracker, type RhythmFeatures } from "./rhythm";
import { createActivityGate, gateFrame, type ActivityReading } from "./activity";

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
  /** What the trained heads heard this patch: the second ear's embedding when there is one, else YAMNet's.
   * Kept so a replay can try another head or threshold on the same hearing without running the models again. */
  headInput: Float32Array;
  features: RhythmFeatures;
  /** How driving the music has sounded over the last seconds, 0 (mellow) to 1 (driving). */
  drive: number;
  instruments: InstrumentReading[];
  /** The same reading through the church instrument contract (instruments.ts). New screens read this. */
  instrumentFrame: InstrumentFrame;
  moment: MomentScores;
  /** What kind of sound the room held over the last two seconds (activity.ts). */
  activity: ActivityReading;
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

/**
 * A second ear for the instrument head: a model that reads raw audio windows (EfficientAT reads
 * 0.96 s at 32 kHz). YAMNet still runs for the moments and the round 2 rules; this one's embedding
 * replaces YAMNet's as the head's input. Its window ends where YAMNet's patch ends.
 */
export interface SecondEar {
  /** Its input rate, for example 32000. */
  rate: number;
  /** Samples per window at that rate, for example 30720. */
  window: number;
  embed(window: Float32Array): Promise<Float32Array>;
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
  /** The head's own ear when it is not YAMNet. Absent: YAMNet's embedding feeds the head. */
  secondEar?: SecondEar;
  /**
   * Round 4's music head, on the same ear as `head` (or YAMNet when there is no head). It decides only
   * the entries in its `takes`. Absent: the round 3 reading, unchanged.
   */
  music?: MlpHead;
  /**
   * The room gate (activity.ts): names nothing in room noise or silence, and only voices in speech.
   * On unless set to false, which gives the reading exactly as it was before the gate.
   */
  roomGate?: boolean;
  /**
   * Hear YAMNet's patches at the level the bench trained and measured at: the loudest moment of about the
   * last ten seconds scaled to a peak of 0.5, with at most 30 dB of lift. The bench scaled every piece so;
   * live, a phone at the back or upstairs hears the band 20 to 40 dB lower, and YAMNet's log-mel front end
   * reads a quiet band differently from a loud one. Rhythm and everything else keep the raw level. Off
   * unless set, which gives the reading exactly as before.
   */
  levelMatch?: boolean;
}

/** The most lift the level match gives, so a quiet room's hiss is not raised to the level of a band. */
export const LEVEL_MATCH_MAX_GAIN = 32;
/** Blocks of the level match's peak memory, each 0.48 s: about ten seconds. */
const LEVEL_MATCH_BLOCKS = 20;

const RATE = 16000;
/** About ten seconds of patches, one every 0.48 s. */
const SECOND_EAR_PEAK_WINDOWS = 21;

export function createRecogniser(options: RecogniserOptions): Recogniser {
  const { infer, onFrame } = options;
  const now = options.now ?? Date.now;
  const resampler = createResampler(options.inputRate);
  const frontend = createMelFrontend();
  const levelMatch = options.levelMatch === true;
  // A second front end for YAMNet's patches only, fed the level-matched samples; the first keeps feeding rhythm.
  const matchedFrontend = levelMatch ? createMelFrontend() : null;
  const matchPeaks: number[] = [];
  let matchBlockPeak = 0;
  let matchBlockCount = 0;
  let matchGain = 1;
  const rhythm = createRhythmTracker();
  const fused = options.calibration ? createFusedReader(options.calibration, 3, options.head ?? null, options.music ?? null) : null;

  const gate = createActivityGate();
  const gated = options.roomGate !== false;
  const cutoff = options.physicsCutoff ?? null;
  const second = options.secondEar ?? null;
  const secondResampler = second ? createResampler(options.inputRate, second.rate) : null;
  const secondRing = new Float32Array(second ? second.window : 0);
  let secondAt = 0;

  // The bench scaled each piece to a peak of 0.5 before the ear heard it. Live there is no whole
  // piece, so the loudest moment of about the last ten seconds stands in for it.
  const recentPeaks: number[] = [];
  function secondWindow(): Float32Array {
    const out = new Float32Array(secondRing.length);
    const at = secondAt % secondRing.length;
    out.set(secondRing.subarray(at), 0);
    out.set(secondRing.subarray(0, at), secondRing.length - at);
    let peak = 0;
    for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i] as number));
    recentPeaks.push(peak);
    if (recentPeaks.length > SECOND_EAR_PEAK_WINDOWS) recentPeaks.shift();
    const gain = 0.5 / Math.max(1e-4, ...recentPeaks);
    for (let i = 0; i < out.length; i++) out[i] = (out[i] as number) * gain;
    return out;
  }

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
  const driveTracker = createDriveTracker();

  function patch(): Float32Array {
    const out = new Float32Array(PATCH_FRAMES * MEL_BANDS);
    for (let i = 0; i < PATCH_FRAMES; i++) out.set(ring[(frames - PATCH_FRAMES + i) % PATCH_FRAMES] as Float32Array, i * MEL_BANDS);
    return out;
  }

  function run(input: Float32Array, timeSeconds: number, features: RhythmFeatures, audio: Float32Array | null, window: Float32Array | null): Promise<void> {
    const started = now();
    return Promise.all([infer(input, 1), second && window ? second.embed(window) : Promise.resolve(null)])
      .then(([{ scores, embeddings }, other]) => {
        const s = scores.slice(0, CLASS_COUNT);
        const instruments = readInstruments(s);
        const embedding = embeddings.slice(0, EMBEDDING_SIZE);
        const read = fused ? fused.read(s, other ?? embedding, timeSeconds) : readEntries(s, timeSeconds);
        const physical = audio ? withPhysics(read, { talkingDrum: talkingDrumGlide(audio, RATE) }, cutoff) : read;
        const activity = gate.next(s);
        const drive = driveTracker.push(timeSeconds, s);
        const instrumentFrame = gated ? gateFrame(physical, activity) : physical;
        onFrame({
          timeSeconds,
          scores: s,
          embedding,
          headInput: other ?? embedding,
          features,
          drive,
          instruments,
          instrumentFrame,
          moment: scoreMoments(s, features, drive),
          activity,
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
      if (secondResampler) {
        const more = secondResampler.push(block);
        for (let i = 0; i < more.length; i++) secondRing[(secondAt + i) % secondRing.length] = more[i] as number;
        secondAt += more.length;
      }
      if (heard.length) {
        for (let i = 0; i < samples.length; i++) heard[(heardAt + i) % heard.length] = samples[i] as number;
        heardAt += samples.length;
      }
      const onFrame = (frame: Float32Array): void => {
        ring[frames % PATCH_FRAMES]!.set(frame);
        frames++;
        if (frames >= PATCH_FRAMES && (frames - PATCH_FRAMES) % PATCH_HOP_FRAMES === 0) {
          // Real time comes first: if the model is behind, this patch is skipped, not queued.
          if (busy) droppedCount++;
          else busy = run(patch(), (frames + 1.5) / 100, rhythm.features(), heard.length ? window16k() : null, second ? secondWindow() : null);
        }
      };
      if (matchedFrontend) {
        frontend.push(samples, (frame) => rhythm.push(frame));
        const scaled = new Float32Array(samples.length);
        for (let i = 0; i < samples.length; i++) {
          const v = samples[i] as number;
          matchBlockPeak = Math.max(matchBlockPeak, Math.abs(v));
          // 7680 samples is 0.48 s at 16 kHz, one patch hop.
          if (++matchBlockCount === 7680) {
            matchPeaks.push(matchBlockPeak);
            if (matchPeaks.length > LEVEL_MATCH_BLOCKS) matchPeaks.shift();
            matchGain = Math.min(LEVEL_MATCH_MAX_GAIN, 0.5 / Math.max(1e-6, ...matchPeaks));
            matchBlockPeak = 0;
            matchBlockCount = 0;
          }
          scaled[i] = v * matchGain;
        }
        matchedFrontend.push(scaled, onFrame);
      } else
        frontend.push(samples, (frame) => {
          rhythm.push(frame);
          onFrame(frame);
        });
    },
    async settle() {
      while (busy) await busy;
    },
    dropped: () => droppedCount,
    reset() {
      resampler.reset();
      frontend.reset();
      matchedFrontend?.reset();
      matchPeaks.length = 0;
      matchBlockPeak = 0;
      matchBlockCount = 0;
      matchGain = 1;
      rhythm.reset();
      driveTracker.reset();
      fused?.reset();
      gate.reset();
      frames = 0;
      droppedCount = 0;
      heard.fill(0);
      heardAt = 0;
      secondResampler?.reset();
      secondRing.fill(0);
      secondAt = 0;
      recentPeaks.length = 0;
    },
  };
}
