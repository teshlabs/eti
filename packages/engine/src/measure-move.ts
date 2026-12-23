/**
 * Measuring the move: after the volunteer brings the main fader down, how much of what the room hears
 * came through the PA, and how much straight off the stage.
 *
 * The main fader moves everything the PA sends, echoes included, but not the drums, amps, wedges and
 * voices heard straight from the stage. With the room's sound made of a PA part P and a stage part S,
 * pulling the main down by N dB leaves P * 10^(-N/10) + S, so the room falls by
 *   d = -10 log10(1 - p (1 - 10^(-N/10))),   p = P / (P + S),
 * and the PA's share follows from what was measured:
 *   p = (1 - 10^(-d/10)) / (1 - 10^(-N/10)).
 * Only the change in level is used, so the phone needs no calibration.
 */

export interface MoveMeasure {
  /** How far the main was asked to come down, dB. */
  askedDb: number;
  /** How far the room actually fell, dB. */
  measuredDb: number;
  /** The PA's share of what the room heard before the move, 0 to 1. */
  paShare: number;
  /**
   * pa: the room fell about as asked, so the PA was the problem.
   * stage: the room barely fell, so most of the loudness comes straight off the stage.
   * mixed: somewhere between. unclear: the move was too small to read, or the music moved more than it did.
   */
  verdict: "pa" | "mixed" | "stage" | "unclear";
}

/** Below this the move is lost in how much music moves from one stretch to the next. */
export const SMALLEST_READABLE_MOVE_DB = 2;
/** The PA carries at least this share: the move did its job. */
export const PA_SHARE = 0.75;
/** The PA carries at most this share: most of the sound is from the stage. */
export const STAGE_SHARE = 0.4;

export function paShareFromMove(askedDb: number, measuredDb: number): number {
  if (!(askedDb > 0)) return NaN;
  const share = (1 - Math.pow(10, -measuredDb / 10)) / (1 - Math.pow(10, -askedDb / 10));
  return Math.min(1, Math.max(0, share));
}

/**
 * Judges one move from the room level before and after, each a median over a few seconds of the same
 * moment. `swingDb` is how much the level moved within the before window: a room fall smaller than that
 * cannot be told from the music, unless the move was large enough to stand clear of it.
 */
export function measureMove(askedDb: number, beforeDb: number, afterDb: number, swingDb = 0): MoveMeasure {
  const measuredDb = beforeDb - afterDb;
  const paShare = paShareFromMove(askedDb, measuredDb);
  let verdict: MoveMeasure["verdict"];
  if (!(askedDb >= SMALLEST_READABLE_MOVE_DB) || !Number.isFinite(paShare)) verdict = "unclear";
  // The music rising through the check by more than the move would read as a stage-heavy room. Say unclear instead.
  else if (measuredDb < -Math.max(1, swingDb)) verdict = "unclear";
  else if (paShare >= PA_SHARE) verdict = "pa";
  else if (paShare <= STAGE_SHARE) verdict = swingDb >= askedDb ? "unclear" : "stage";
  else verdict = "mixed";
  return { askedDb, measuredDb, paShare, verdict };
}
