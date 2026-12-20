import { createCascade, highpassSection, lowpassSection, type Biquad } from "@eti/dsp";

/**
 * Layer 1, the listen guard. It decides how far to trust what the phone is hearing and
 * says why not, so every later layer can refuse to advise on bad input ("Check the phone",
 * "Over 100 dB") instead of guessing. It runs on every block, about every 10 ms.
 *
 * What it can and cannot see:
 * - Clipping, silence and handling are judged from the signal alone.
 * - A covered microphone is judged against the room's own recent spectrum, so it
 *   catches a mic that is covered while listening. A mic that was covered from the
 *   start has no baseline here; the soundcheck phone check (Phase 2) tests for that.
 * - The motion sensor is a browser API and belongs to the app, which can raise
 *   `handling` itself and merge it in.
 */

export type GuardIssue = "clipping" | "silent" | "handling" | "covered";

export interface GuardReport {
  /** 0 to 1. Later layers should not give advice below about 0.5. */
  confidence: number;
  issues: GuardIssue[];
  /** RMS of the block in dBFS, negative infinity for digital silence. */
  levelDbfs: number;
  /** Share of the last second's samples sitting on the phone's ceiling, 0 to 1. Light peaks are not an issue. */
  clipFraction?: number;
}

export interface ListenGuard {
  /** Feed the next block of mono samples; any length, usually about 10 ms. */
  process(block: Float32Array): GuardReport;
  reset(): void;
}

// How much each problem lowers confidence. Silence leaves nothing to trust.
const CONFIDENCE: Record<GuardIssue, number> = { clipping: 0.3, handling: 0.2, covered: 0.2, silent: 0 };
// Light peaks lower confidence a little, in proportion, never below this.
const LIGHT_CLIP_FLOOR = 0.85;

const CLIP_LEVEL = 0.99;
// A sine near full scale touches the limit for one or two samples; a clipped signal sits on it.
const CLIP_RUN = 4;
// The one-second share already keeps the flag up for about a second after overload stops.
const CLIP_HOLD_SECONDS = 0.25;
// A loud church makes the odd peak touch the ceiling (a kick, a cymbal crash) while the level and the
// spectrum still read true within a fraction of a dB, so that is not overload. Overload is the phone's
// microphone sitting on its ceiling for a real share of the time, as when someone sings into it from a
// few centimetres (too strict before: Daniel, 20 Dec 2026). Below this share the guard keeps measuring.
const CLIP_HEAVY_FRACTION = 0.01;
const CLIP_WINDOW_SECONDS = 1;
// Judged over at least half a second, so one clipped peak in the first moments is not a large share of very little.
const CLIP_MIN_SPAN_SECONDS = 0.5;

const SILENCE_DBFS = -70;
const SILENCE_SECONDS = 1;

// Handling thumps are mostly below 25 Hz, where music and speech put almost nothing.
const HANDLING_SUB_HZ = 25;
const HANDLING_DC_HZ = 3;
// Pink room noise sits near +1 dB and a kick drum near +4 dB on this measure; a hand on the phone is far above 10.
const HANDLING_RATIO_DB = 10;
// Long enough to span several cycles of a 25 Hz tone; a shorter average of such low frequencies is mostly noise.
const HANDLING_SMOOTH_SECONDS = 0.3;
const HANDLING_MIN_SUB_DBFS = -45;
const HANDLING_HOLD_SECONDS = 1;
// A hand is a knock or a rub, a generator or an air conditioner is a steady rumble in the same
// band. So the low band must also jump above its own recent floor. The floor is read from a
// 0.1 s average (long enough to span a 25 Hz cycle), falls within a fraction of a second between
// knocks and rises over a second or two, so a rumble that stays becomes the floor.
const HANDLING_FLOOR_INPUT_SECONDS = 0.1;
const HANDLING_FLOOR_FALL_SECONDS = 0.2;
const HANDLING_FLOOR_RISE_SECONDS = 1.5;
const HANDLING_JUMP_DB = 6;
// The low-pass filters take a moment to settle after the mic opens; in that time the floor is
// still finding its level, so it follows quickly and nothing is called handling yet.
const HANDLING_SETTLE_SECONDS = 1;

// Covered: the high band falls well below its usual share of the room's sound.
// A change of content (someone talking after a fan's hiss, a sermon after the music) also lowers
// that share, so three things must agree before calling it covered: the top band's share fell,
// the 2 to 4 kHz presence band's share fell too (speech is strong there, a hand or pocket kills
// it), and the top band itself got quieter than it usually is (new content adds sound, it does
// not take the room's own hiss away).
const COVER_HF_HZ = 4000;
const COVER_PRESENCE_LOW_HZ = 2000;
const COVER_PRESENCE_HIGH_HZ = 4000;
const COVER_PRESENCE_DROP_DB = 12;
const COVER_HF_LEVEL_DROP_DB = 6;
const COVER_MID_LOW_HZ = 200;
const COVER_MID_HIGH_HZ = 1000;
const COVER_MIN_MID_DBFS = -55;
const COVER_DROP_DB = 15;
const COVER_RECOVER_DB = 10;
const COVER_FAST_SECONDS = 1;
const COVER_BASELINE_SECONDS = 30;
const COVER_BASELINE_WARMUP_SECONDS = 5;
const COVER_HOLD_SECONDS = 1.5;

const toDb = (power: number): number => (power > 0 ? 10 * Math.log10(power) : Number.NEGATIVE_INFINITY);

export function createListenGuard(sampleRate: number): ListenGuard {
  if (!(sampleRate > 0)) throw new RangeError("sampleRate must be positive");

  const makeFilters = (): { sub: Biquad; mid: Biquad; hf: Biquad; presence: Biquad } => ({
    // Two second-order stages each, so the stop bands are steep enough to separate the regions.
    // The DC block keeps a phone's steady offset out of the floor, so a knock still stands out above it.
    sub: createCascade([highpassSection(HANDLING_DC_HZ, sampleRate), lowpassSection(HANDLING_SUB_HZ, sampleRate), lowpassSection(HANDLING_SUB_HZ, sampleRate)]),
    mid: createCascade([
      highpassSection(COVER_MID_LOW_HZ, sampleRate),
      lowpassSection(COVER_MID_HIGH_HZ, sampleRate),
    ]),
    hf: createCascade([highpassSection(COVER_HF_HZ, sampleRate), highpassSection(COVER_HF_HZ, sampleRate)]),
    presence: createCascade([
      highpassSection(COVER_PRESENCE_LOW_HZ, sampleRate),
      lowpassSection(COVER_PRESENCE_HIGH_HZ, sampleRate),
    ]),
  });
  let filters = makeFilters();

  let clipRun = 0;
  let clipHoldLeft = 0;
  // Clipped and total samples per block over the last second, so the share is a sliding one.
  let clipBlocks: Array<[number, number]> = [];
  let clipCount = 0;
  let sampleCount = 0;
  let silentFor = 0;
  let handlingHoldLeft = 0;
  let coverHoldLeft = 0;
  let covered = false;
  // Smoothed powers, updated per block with a time constant.
  let fastHf = 0;
  let fastMid = 0;
  let fastPresence = 0;
  let baselineDb = Number.NaN;
  let presenceBaselineDb = Number.NaN;
  let hfBaselineDb = Number.NaN;
  let baselineAge = 0;
  let subSmooth = 0;
  let subShort = 0;
  let subFloorDb = Number.NaN;
  let elapsed = 0;
  let midSmooth = 0;

  const smooth = (previous: number, value: number, seconds: number, blockSeconds: number): number =>
    previous + (1 - Math.exp(-blockSeconds / seconds)) * (value - previous);

  return {
    process(block) {
      const n = block.length;
      if (n === 0) return { confidence: 1, issues: [], levelDbfs: Number.NEGATIVE_INFINITY, clipFraction: 0 };
      const blockSeconds = n / sampleRate;

      let sum = 0;
      let subSum = 0;
      let midSum = 0;
      let hfSum = 0;
      let presenceSum = 0;
      let clippedInBlock = 0;
      for (let i = 0; i < n; i++) {
        const x = block[i] as number;
        sum += x * x;
        if (Math.abs(x) >= CLIP_LEVEL) {
          clipRun++;
          // The run's first samples count too once it is long enough to be a clip, not a touch.
          if (clipRun === CLIP_RUN) clippedInBlock += CLIP_RUN;
          else if (clipRun > CLIP_RUN) clippedInBlock++;
        } else {
          clipRun = 0;
        }
        const s = filters.sub.step(x);
        const m = filters.mid.step(x);
        const h = filters.hf.step(x);
        const p = filters.presence.step(x);
        subSum += s * s;
        midSum += m * m;
        hfSum += h * h;
        presenceSum += p * p;
      }
      const power = sum / n;
      const levelDbfs = toDb(power);

      // Clipping: the share of the last second spent on the ceiling.
      clipBlocks.push([clippedInBlock, n]);
      clipCount += clippedInBlock;
      sampleCount += n;
      while (sampleCount - (clipBlocks[0]?.[1] ?? 0) >= CLIP_WINDOW_SECONDS * sampleRate) {
        const [c, k] = clipBlocks.shift() as [number, number];
        clipCount -= c;
        sampleCount -= k;
      }
      const clipFraction = clipCount / Math.max(sampleCount, CLIP_MIN_SPAN_SECONDS * sampleRate);
      if (clipFraction >= CLIP_HEAVY_FRACTION) clipHoldLeft = CLIP_HOLD_SECONDS;
      else clipHoldLeft = Math.max(0, clipHoldLeft - blockSeconds);

      // Silence
      if (levelDbfs < SILENCE_DBFS) silentFor += blockSeconds;
      else silentFor = 0;

      // Handling: a thump below the music's range, loud enough to matter, that stands out from
      // the low band's own recent floor.
      elapsed += blockSeconds;
      const settling = elapsed < HANDLING_SETTLE_SECONDS;
      subSmooth = smooth(subSmooth, subSum / n, HANDLING_SMOOTH_SECONDS, blockSeconds);
      subShort = smooth(subShort, subSum / n, HANDLING_FLOOR_INPUT_SECONDS, blockSeconds);
      midSmooth = smooth(midSmooth, midSum / n, HANDLING_SMOOTH_SECONDS, blockSeconds);
      const subShortDb = Math.max(toDb(subShort), -200);
      if (Number.isNaN(subFloorDb)) subFloorDb = subShortDb;
      subFloorDb = smooth(subFloorDb, subShortDb, subShortDb < subFloorDb || settling ? HANDLING_FLOOR_FALL_SECONDS : HANDLING_FLOOR_RISE_SECONDS, blockSeconds);
      if (
        !settling &&
        toDb(subSmooth) > HANDLING_MIN_SUB_DBFS &&
        toDb(subSmooth) - toDb(midSmooth) > HANDLING_RATIO_DB &&
        toDb(subSmooth) - subFloorDb > HANDLING_JUMP_DB
      ) {
        handlingHoldLeft = HANDLING_HOLD_SECONDS;
      } else {
        handlingHoldLeft = Math.max(0, handlingHoldLeft - blockSeconds);
      }

      // Covered: compare the high band's share against the room's own slow average.
      fastHf = smooth(fastHf, hfSum / n, COVER_FAST_SECONDS, blockSeconds);
      fastMid = smooth(fastMid, midSum / n, COVER_FAST_SECONDS, blockSeconds);
      fastPresence = smooth(fastPresence, presenceSum / n, COVER_FAST_SECONDS, blockSeconds);
      const midActive = toDb(fastMid) > COVER_MIN_MID_DBFS;
      const ratioDb = toDb(fastHf) - toDb(fastMid);
      const presenceRatioDb = toDb(fastPresence) - toDb(fastMid);
      const hfDb = toDb(fastHf);
      if (midActive && Number.isFinite(ratioDb) && Number.isFinite(presenceRatioDb) && Number.isFinite(hfDb)) {
        if (Number.isNaN(baselineDb)) baselineDb = ratioDb;
        if (Number.isNaN(presenceBaselineDb)) presenceBaselineDb = presenceRatioDb;
        if (Number.isNaN(hfBaselineDb)) hfBaselineDb = hfDb;
        if (!covered) {
          baselineDb = smooth(baselineDb, ratioDb, COVER_BASELINE_SECONDS, blockSeconds);
          presenceBaselineDb = smooth(presenceBaselineDb, presenceRatioDb, COVER_BASELINE_SECONDS, blockSeconds);
          hfBaselineDb = smooth(hfBaselineDb, hfDb, COVER_BASELINE_SECONDS, blockSeconds);
          baselineAge += blockSeconds;
        }
        const judged = baselineAge >= COVER_BASELINE_WARMUP_SECONDS;
        const muffled =
          ratioDb < baselineDb - COVER_DROP_DB &&
          presenceRatioDb < presenceBaselineDb - COVER_PRESENCE_DROP_DB &&
          hfDb < hfBaselineDb - COVER_HF_LEVEL_DROP_DB;
        if (judged && muffled) coverHoldLeft = COVER_HOLD_SECONDS;
        else if (ratioDb > baselineDb - COVER_RECOVER_DB) coverHoldLeft = 0;
        else coverHoldLeft = Math.max(0, coverHoldLeft - blockSeconds);
        covered = coverHoldLeft > 0;
      } else {
        // Nothing to judge against: no sound in the mid band. Hold the last verdict for a moment.
        coverHoldLeft = Math.max(0, coverHoldLeft - blockSeconds);
        covered = coverHoldLeft > 0;
      }

      const issues: GuardIssue[] = [];
      if (silentFor >= SILENCE_SECONDS) issues.push("silent");
      if (clipHoldLeft > 0) issues.push("clipping");
      if (handlingHoldLeft > 0) issues.push("handling");
      if (covered) issues.push("covered");
      const light = clipFraction > 0 ? Math.max(LIGHT_CLIP_FLOOR, 1 - (clipFraction / CLIP_HEAVY_FRACTION) * (1 - LIGHT_CLIP_FLOOR)) : 1;
      const confidence = issues.reduce((c, issue) => Math.min(c, CONFIDENCE[issue]), light);
      return { confidence, issues, levelDbfs, clipFraction };
    },
    reset() {
      filters = makeFilters();
      clipRun = 0;
      clipHoldLeft = 0;
      clipBlocks = [];
      clipCount = 0;
      sampleCount = 0;
      silentFor = 0;
      handlingHoldLeft = 0;
      coverHoldLeft = 0;
      covered = false;
      fastHf = 0;
      fastMid = 0;
      fastPresence = 0;
      baselineDb = Number.NaN;
      presenceBaselineDb = Number.NaN;
      hfBaselineDb = Number.NaN;
      baselineAge = 0;
      subSmooth = 0;
      subShort = 0;
      subFloorDb = Number.NaN;
      elapsed = 0;
      midSmooth = 0;
    },
  };
}
