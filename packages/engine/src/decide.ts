import {
  COMBINATIONS,
  MAX_CHECK_WINDOW_SECONDS,
  METRICS,
  PROBLEMS,
  RAISING_ACTIONS,
  buildAdvice,
  checkFix,
  resolveChannel,
  matchProblem,
  pickCause,
  severityOf,
  type Advice,
  type Avoid,
  type Fix,
  type MixContext,
  type Problem,
  type Situation,
  ungated,
  priorityTier,
  relevance,
} from "@eti/knowledge";
import { OPEN_AFTER_SECONDS } from "./program-gate";
import { measureMove, type MoveMeasure } from "./measure-move";

/**
 * Layer 5, decide. From the problems the bank says are happening, pick the one thing to tell the
 * volunteer next, say it with their mixer's words, then listen again and report whether it helped.
 *
 *   score = severity x confidence x fixability x relevance(moment, problem), under a fixed order:
 *   feedback, then the system distorting, then ear safety. The card on screen stays until another
 *   one scores 25% higher, so the advice does not flip between two problems.
 *
 * One fix at a time: the rest wait in the queue. After "I did it" the layer holds still while the
 * room is measured again, then says Helped, No change or Worse. Worse offers the move back. Every move
 * is followed by a short settle (6 seconds, 8 for big moves and faders) so a second change is not
 * stacked on one still being heard. Feedback is never held back by a check or a settle.
 */

export type CardState = "todo" | "checking" | "helped" | "no-change" | "worse" | "undone" | "unclear";

export interface Card {
  problemId: string;
  /** The problem in one line, "The sound is muddy". */
  title: string;
  advice: Advice;
  severity: number;
  confidence: number;
  fixability: number;
  score: number;
  state: CardState;
  /** Only after a result: what was measured before and after, in the problem's own metric. */
  before: number | null;
  after: number | null;
  /** Shown after Worse: the same move in reverse. */
  undo: Advice | null;
  /** When the volunteer tapped "I did it", in engine seconds. */
  doneAt: number | null;
  /** While checking: how long the listening lasts, from the tap, in seconds. Null otherwise. */
  windowSeconds: number | null;
  /** After the main fader came down: how much of the room's sound came through the PA, measured from the room's fall. */
  move?: MoveMeasure | null;
}

export interface DecisionState {
  /** What the screen should say overall. */
  status: "quiet" | "unsure" | "advice" | "checking" | "cooling";
  headline: string;
  note: string;
  /** The first card is the one to act on now. Results of recent fixes stay at the top for a while. */
  cards: Card[];
  /**
   * Problems that are happening but that nothing on this mixer can fix. They show on the tile and
   * in Learn as "Your mixer has no knob for this sound", and no card is offered for them.
   */
  noKnob: NoKnob[];
  /** Everything that happened, oldest first, for the after-service report. */
  log: LogEntry[];
}

export interface NoKnob {
  problemId: string;
  title: string;
  note: string;
}

export const NO_KNOB_NOTE = "Your mixer has no knob for this sound";

export interface LogEntry {
  timeSeconds: number;
  kind: "advised" | "done" | "result" | "undone" | "skipped";
  problemId: string;
  text: string;
  result?: "helped" | "no-change" | "worse" | "unclear";
  before?: number | null;
  after?: number | null;
}

export interface DecideInput {
  timeSeconds: number;
  situation: Situation;
  context: MixContext;
  /** 0 to 1, from the listen guard. Below 0.5 nothing is advised. */
  confidence: number;
  /** False in the first seconds of a moment, while the moment is still only a guess. */
  momentConfirmed: boolean;
  /** What the listen guard reports, such as "clipping". Lets clipping alone leave loudness and feedback advice on. */
  guardIssues?: readonly string[];
}

export interface DeciderOptions {
  /** Settle time, and listening window, after a small move. Default 6. */
  smallMoveSeconds?: number;
  /** Same after a move of 3 dB or more, or any fader move. Default 8. */
  bigMoveSeconds?: number;
  /** Seconds a result card stays at the top. Default 30. */
  resultShownSeconds?: number;
  /** Cards offered at once. Default 3. */
  queueSize?: number;
  /** Seconds a skipped or exhausted problem stays quiet. Default 300. */
  mutedSeconds?: number;
  /** The problems to listen for. Default: the whole bank. Tests use this to try one hand-built problem. */
  problems?: readonly Problem[];
}

export interface Decider {
  update(input: DecideInput): DecisionState;
  /** The volunteer made the change. */
  didIt(timeSeconds: number): DecisionState;
  /** The volunteer put it back after Worse. */
  undone(timeSeconds: number): DecisionState;
  /** The volunteer will not do this one. */
  skip(problemId: string, timeSeconds: number): DecisionState;
  state(): DecisionState;
  reset(): void;
  /**
   * The last main fader move measured in the current moment (measure-move.ts), or null. Its verdict tells
   * the situation whether the loudness comes off the stage, where the main fader cannot reach.
   */
  move(): MoveMeasure | null;
}

/** A move at least this big, or any change of a fader, counts as big for the cool-down. */
const BIG_MOVE_DB = 3;
/** Fraction of the expected change that counts as helped. */
const HELPED_FRACTION = 0.6;
/** Fraction of the expected change in the wrong direction that counts as worse. */
const WORSE_FRACTION = 0.3;
/**
 * How long a fix that did not help stays out of the offers. A different moment is a different
 * problem, so a change of moment clears it sooner; otherwise a failed fix would be blocked for the
 * rest of the service even once the room, the band or the mixer settings have all moved on.
 */
const TRIED_FOR_SECONDS = 15 * 60;
/** The overall level moving this much while a fix is being checked means the music changed, not the fix. */
const LEVEL_MOVE_DB = 4;
/**
 * How long to listen after the tap: the settle time for the move, or one second longer than the
 * metric takes to settle, whichever is longer, and never more than the longest check allows.
 */
export function checkWindow(settleSeconds: number, metric: string): number {
  const integration = METRICS[metric]?.integrationSeconds ?? 0;
  return Math.min(MAX_CHECK_WINDOW_SECONDS, Math.max(settleSeconds, integration + 1));
}

/** Seconds of history averaged for a before or after reading. */
const READING_SECONDS = 5;
/** Volunteers change the mixer first and tap afterwards; this much of the lead-up to the tap is not trusted as "before". */
const TAP_LAG_SECONDS = 10;

/**
 * Problems that may still be advised while the phone is clipping. Clipping means the room is louder
 * than the phone can measure, which is itself the likely cause, and it does not make a ring or a
 * "too loud" reading less true. Balance and tone readings are not trustworthy then and stay off.
 */
const ALLOWED_WHILE_CLIPPING: ReadonlySet<string> = new Set(["too-loud-for-moment", "clipping-distortion", "ear-exposure-high"]);

const INVERSE = { cut: "boost", boost: "cut", down: "up", up: "down" } as const;

function matchesAvoid(fix: Fix, avoid: Avoid): boolean {
  if (!(fix.control === avoid.control || fix.control.startsWith(`${avoid.control}.`))) return false;
  if (fix.action !== avoid.action) return false;
  if (avoid.below_hz !== undefined && !(fix.freq_hz !== undefined && fix.freq_hz < avoid.below_hz)) return false;
  if (avoid.above_hz !== undefined && !(fix.freq_hz !== undefined && fix.freq_hz > avoid.above_hz)) return false;
  return true;
}

/** The fixed order first, then severity; a tie goes to the earlier id so the answer never flips between runs. */
function outranks(a: Problem, b: Problem, s: Situation): boolean {
  const rank = (p: Problem): number => priorityTier(p) * 10 + severityOf(p, s);
  const ra = rank(a);
  const rb = rank(b);
  return ra > rb || (ra === rb && a.id < b.id);
}

/** A card must beat the one on screen by this factor to take its place. */
const SWITCH_FACTOR = 1.25;

export function inverseFix(fix: Fix): Fix | null {
  const inverse = (INVERSE as Record<string, "cut" | "boost" | "down" | "up">)[fix.action];
  return inverse === undefined ? null : { ...fix, action: inverse };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
}

interface InFlight {
  card: Card;
  problem: Problem;
  fix: Fix;
  causeKey: string;
  fixIndex: number;
  startedAt: number;
  endsAt: number;
  before: number | null;
  /** The moment when the volunteer tapped, to notice it changing under the check. */
  moment: string | null;
  momentChanged: boolean;
  /** The program gate closed during the check: the room fell quiet, so the reading says nothing about the fix. */
  programLost: boolean;
  /** Overall level before the change, to notice the music getting louder or softer. */
  levelBefore: number | null;
  /** How far the overall level moved within the before window, dB: what the music alone does. */
  levelSwing: number | null;
}

export function createDecider(options: DeciderOptions = {}): Decider {
  const smallMove = options.smallMoveSeconds ?? 6;
  const bigMove = options.bigMoveSeconds ?? 8;
  const resultShown = options.resultShownSeconds ?? 30;
  const queueSize = options.queueSize ?? 3;
  const mutedFor = options.mutedSeconds ?? 300;
  const measurable = (options.problems ?? PROBLEMS).filter((p) => p.measurable);

  // Each feedback problem's last active time and the input numbers its fixes touch, kept for the no-raise-after-ring rule.
  let rang = new Map<string, { last: number; channels: Set<number> }>();
  let heldSince = new Map<string, number>();
  // The last readable main fader move, and the moment it was measured in.
  let lastMove: { measure: MoveMeasure; moment: string | null } | null = null;
  // When the program gate last opened, or null while it is closed.
  let gateOpenedAt: number | null = null;
  // Fixes that did nothing or made it worse, so the next one is tried. Key: problem, cause, fix index.
  let tried = new Map<string, number>();
  let mutedUntil = new Map<string, number>();
  let shownCount = new Map<string, number>();
  let history: Array<{ t: number; metrics: Record<string, number | null | undefined> }> = [];
  let lastSample = -Infinity;
  let queue: Card[] = [];
  let noKnob: NoKnob[] = [];
  let queueMeta = new Map<string, { problem: Problem; fix: Fix; causeKey: string; fixIndex: number }>();
  let flight: InFlight | null = null;
  let recent: Card[] = [];
  let recentUntil = new Map<string, number>();
  let coolingUntil = 0;
  let log: LogEntry[] = [];
  let last: DecisionState = { status: "quiet", headline: "Listening", note: "Nothing to fix.", cards: [], noKnob: [], log: [] };
  let now = 0;
  let confidenceNow = 1;
  let currentKey: string | null = null;
  let lastMoment: string | null = null;
  let knownMoment: string | null = null;
  let clippingOnly = false;
  // When the card now at the front reached it, in engine seconds.
  let frontSince = 0;

  /**
   * The reading from before the volunteer's change. The tap comes after the change, so the
   * seconds just before it already hold the effect. Use the time the card was up, leaving out
   * the last stretch before the tap; if it was up only briefly, use the seconds before it appeared.
   */
  function beforeReading(metric: string, tapAt: number): number | null {
    const upFor = tapAt - frontSince;
    if (upFor >= TAP_LAG_SECONDS) return reading(metric, tapAt - TAP_LAG_SECONDS, frontSince);
    return reading(metric, frontSince);
  }

  /** Highest less lowest of a metric over the same stretch a before reading uses. */
  function beforeSwing(metric: string, tapAt: number): number | null {
    const upFor = tapAt - frontSince;
    const at = upFor >= TAP_LAG_SECONDS ? tapAt - TAP_LAG_SECONDS : frontSince;
    const from = upFor >= TAP_LAG_SECONDS ? frontSince : frontSince - READING_SECONDS;
    let lo = Infinity;
    let hi = -Infinity;
    for (const h of history) {
      if (h.t < from || h.t > at) continue;
      const v = h.metrics[metric];
      if (typeof v === "number" && Number.isFinite(v)) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    }
    return hi >= lo ? hi - lo : null;
  }

  function reading(metric: string, at: number, from = at - READING_SECONDS): number | null {
    const values: number[] = [];
    for (const h of history) {
      if (h.t < from || h.t > at) continue;
      const v = h.metrics[metric];
      if (typeof v === "number" && Number.isFinite(v)) values.push(v);
    }
    return median(values);
  }

  function result(f: InFlight): Card {
    const { verify } = f.problem;
    // Only the last few seconds of the window, and never anything from before the tap: those still hold the old sound.
    const after = reading(verify.metric, f.endsAt, Math.max(f.startedAt + 1, f.endsAt - READING_SECONDS));
    const before = f.before;
    let kind: "helped" | "no-change" | "worse" | "unclear" = "no-change";
    if (before !== null && after !== null) {
      const improvement = verify.expect === "drop" ? before - after : after - before;
      if (improvement >= HELPED_FRACTION * verify.by) kind = "helped";
      else if (improvement <= -WORSE_FRACTION * verify.by) kind = "worse";
    }
    // A change of moment, or the whole sound moving a long way for reasons the fix's own measure
    // does not cover, means the check measured the music and not the fix. Say so rather than guess.
    const levelAfter = reading("level.dbfs", f.endsAt);
    const ownLevel = verify.metric.startsWith("level.");
    const levelMoved = !ownLevel && f.levelBefore !== null && levelAfter !== null && Math.abs(levelAfter - f.levelBefore) > LEVEL_MOVE_DB;
    if (f.momentChanged || f.programLost || levelMoved) kind = "unclear";
    const inverse = kind === "worse" ? inverseFix(f.fix) : null;
    // Measuring the move: the main fader reaches only what goes through the PA, so how far the room fell
    // against how far the fader came down says how much of the sound comes straight off the stage.
    let move: MoveMeasure | null = null;
    if (f.fix.control === "main.fader" && f.fix.action === "down" && f.fix.amount_db !== undefined && !f.momentChanged && !f.programLost && f.levelBefore !== null && levelAfter !== null) {
      move = measureMove(f.fix.amount_db, f.levelBefore, levelAfter, f.levelSwing ?? 0);
      lastMove = move.verdict === "unclear" ? lastMove : { measure: move, moment: f.moment };
    }
    return {
      ...f.card,
      state: kind as CardState,
      ...(move ? { move } : {}),
      before,
      after,
      undo: inverse ? buildAdvice(f.problem, f.card.advice.causeId, inverse, ctxRef!, 0) : null,
    };
  }

  let ctxRef: MixContext | null = null;

  function compute(input: DecideInput): void {
    const { situation, context, timeSeconds } = input;
    ctxRef = context;
    lastMoment = situation.moment ?? null;
    // A moment the engine could not name is not a change; only one real moment giving way to another is.
    if (lastMoment !== null) {
      if (knownMoment !== null && knownMoment !== lastMoment) tried.clear();
      knownMoment = lastMoment;
    }
    now = timeSeconds;
    // Clipping on its own is the one reason that lets some advice through; any other problem with
    // the listening (covered, handled, silent) still stops everything.
    const issues = input.guardIssues ?? [];
    clippingOnly = issues.includes("clipping") && issues.every((i) => i === "clipping");
    const confidenceIn = clippingOnly ? 1 : input.confidence;
    confidenceNow = clippingOnly ? 1 : input.confidence;
    if (timeSeconds - lastSample >= 1) {
      history.push({ t: timeSeconds, metrics: { ...situation.metrics } });
      lastSample = timeSeconds;
      while (history.length > 0 && (history[0] as { t: number }).t < timeSeconds - 90) history.shift();
    }

    if (flight && situation.moment !== flight.moment) flight.momentChanged = true;

    // Close a fix whose listening window is over.
    if (flight && timeSeconds >= flight.endsAt) {
      const done = result(flight);
      const entry: LogEntry = { timeSeconds, kind: "result", problemId: done.problemId, text: done.advice.instruction, result: done.state as "helped" | "no-change" | "worse" | "unclear", before: done.before, after: done.after };
      log.push(entry);
      // Not tried if it could not be told: the fix may well have worked.
      if (done.state !== "helped" && done.state !== "unclear") tried.set(`${flight.problem.id}:${flight.causeKey}:${flight.fixIndex}`, timeSeconds);
      recent.unshift(done);
      recentUntil.set(done.problemId, timeSeconds + resultShown);
      flight = null;
    }
    recent = recent.filter((c) => (recentUntil.get(c.problemId) ?? 0) > timeSeconds);

    // Nothing playing: only a ring is judged. Every persistence timer starts again, so a problem that was
    // building when the music stopped cannot be "confirmed" the moment it starts, and a quiet room's noise
    // never accumulates into one.
    const programPresent = situation.programPresent !== false;
    if (!programPresent) {
      heldSince.clear();
      gateOpenedAt = null;
      if (flight) flight.programLost = true;
    } else if (gateOpenedAt === null) gateOpenedAt = timeSeconds;
    // A ring is dangerous with nobody on the mic, so a feedback fix may name any input, heard or not.
    const contextFor = (p: Problem): MixContext => (p.family === "feedback" ? ungated(context) : context);

    // Which problems are happening.
    const active: Array<{ problem: Problem; causeId: string }> = [];
    const holding = new Set<string>();
    const trustedEnough = confidenceIn >= 0.5;
    for (const problem of measurable) {
      if (!programPresent && problem.family !== "feedback") continue;
      const match = matchProblem(problem, situation);
      if (!match.holds) {
        heldSince.delete(problem.id);
        continue;
      }
      // Counted for the low-end-before-louder rule from the first second it holds, not once it has lasted: a quiet room must not
      // be offered a raise in the seconds before the boom that goes with it has been confirmed, only to be taken back.
      if ((mutedUntil.get(problem.id) ?? 0) <= timeSeconds) holding.add(problem.id);
      // The gate waited OPEN_AFTER_SECONDS of music before opening. A problem seen in the first frames after it opens
      // has been there at least that long, so those seconds count: advice for a loud start is not two seconds later than it needs to be.
      const justOpened = gateOpenedAt !== null && timeSeconds - gateOpenedAt < 1.5;
      const since = heldSince.get(problem.id) ?? timeSeconds - (justOpened ? OPEN_AFTER_SECONDS : 0);
      heldSince.set(problem.id, since);
      // A moment still being guessed is less certain; feedback does not depend on the moment.
      const confidence = confidenceIn * (input.momentConfirmed || problem.family === "feedback" ? 1 : 0.85);
      if (clippingOnly && problem.family !== "feedback" && !ALLOWED_WHILE_CLIPPING.has(problem.id)) continue;
      if (!trustedEnough || timeSeconds - since < match.persistsSeconds || confidence < problem.detect.confidence_min) continue;
      if ((mutedUntil.get(problem.id) ?? 0) > timeSeconds) continue;
      active.push({ problem, causeId: pickCause(problem, situation) });
    }
    const activeIds = new Set(active.map((a) => a.problem.id));

    // Combination rules.
    const dropped = new Set<string>();
    let noRaise = false;
    for (const rule of COMBINATIONS) {
      if (rule.kind === "suppress") {
        const holds = rule.when_any_active ? rule.when_any_active.some((id) => holding.has(id)) : (rule.when_active ?? []).every((id) => activeIds.has(id));
        if (holds) for (const id of rule.suppress ?? []) dropped.add(id);
      }
      if (rule.kind === "no_raise_while" && (rule.while_any_active ?? []).some((id) => activeIds.has(id))) noRaise = true;
      if (rule.kind === "merge_cause") {
        const both = (rule.problems ?? []).filter((id) => active.find((a) => a.problem.id === id)?.causeId === rule.cause);
        for (const id of both.slice(1)) dropped.add(id);
      }
    }

    // Remember what rang, so a ring that has just cleared cannot be answered by turning that input or the main back up.
    for (const rule of COMBINATIONS) {
      if (rule.kind !== "no_raise_after_ring") continue;
      for (const a of active) {
        if (!(rule.after_clears ?? []).includes(a.problem.id)) continue;
        const channels = new Set<number>();
        for (const fix of a.problem.fixes[a.causeId] ?? []) {
          const ch = fix.channel_of === undefined ? null : resolveChannel(fix.channel_of, contextFor(a.problem));
          if (ch) channels.add(ch.n);
        }
        rang.set(a.problem.id, { last: timeSeconds, channels });
      }
    }
    const refusedAfterRing = (fix: Fix): boolean => {
      if (!(RAISING_ACTIONS as readonly string[]).includes(fix.action)) return false;
      for (const rule of COMBINATIONS) {
        if (rule.kind !== "no_raise_after_ring") continue;
        for (const id of rule.after_clears ?? []) {
          const seen = rang.get(id);
          if (!seen || timeSeconds - seen.last >= (rule.for_s ?? 0)) continue;
          if (fix.control === "main.fader") return true;
          const ch = fix.channel_of === undefined ? null : resolveChannel(fix.channel_of, ungated(context));
          if (fix.control.startsWith("channel.") && ch !== null && seen.channels.has(ch.n)) return true;
        }
      }
      return false;
    };

    // Choose a fix for each remaining problem and score it.
    noKnob = [];
    const candidates: Array<Card & { meta: { problem: Problem; fix: Fix; causeKey: string; fixIndex: number }; tier: number; relevance: number }> = [];
    for (const { problem, causeId } of active) {
      if (dropped.has(problem.id)) continue;
      if (flight && flight.problem.id === problem.id) continue;
      const fixes = problem.fixes[causeId] ?? [];
      let chosen: { fix: Fix; index: number; fixability: number } | null = null;
      let anyAvailable = false;
      let outOfReach = false;
      for (let i = 0; i < fixes.length && chosen === null; i++) {
        const fix = fixes[i] as Fix;
        const triedAt = tried.get(`${problem.id}:${causeId}:${i}`);
        if (triedAt !== undefined && timeSeconds - triedAt < TRIED_FOR_SECONDS) continue;
        if (noRaise && (RAISING_ACTIONS as readonly string[]).includes(fix.action)) continue;
        if (refusedAfterRing(fix)) continue;
        const check = checkFix(fix, contextFor(problem));
        if (!check.available) {
          if (check.reason?.startsWith("No knob")) outOfReach = true;
          continue;
        }
        anyAvailable = true;
        // A fix that a more important active problem says not to do is dropped; the next best is used.
        // Only the more important one is heard, so two problems that forbid each other's fix cannot silence both.
        const forbidden = active.some(
          (other) => other.problem.id !== problem.id && outranks(other.problem, problem, situation) && (other.problem.avoid ?? []).some((a) => matchesAvoid(fix, a)),
        );
        if (forbidden) continue;
        chosen = { fix, index: i, fixability: check.fixability };
      }
      if (chosen === null) {
        // Nothing on this desk can do it. Say so on the tile and in Learn instead of offering a knob that does something else.
        if (!anyAvailable && outOfReach) noKnob.push({ problemId: problem.id, title: problem.words.symptom, note: NO_KNOB_NOTE });
        continue;
      }
      const severity = severityOf(problem, situation);
      const rel = relevance(problem, situation.moment ?? null);
      const confidence = confidenceIn * (input.momentConfirmed || problem.family === "feedback" ? 1 : 0.85);
      // The count goes up the moment a problem reaches the front, so while it stays there the wording
      // must not move to the next variant, or the card would change under the volunteer's thumb.
      const shown = Math.max(0, (shownCount.get(problem.id) ?? 0) - (problem.id === currentKey ? 1 : 0));
      const advice = buildAdvice(problem, causeId, chosen.fix, contextFor(problem), shown);
      candidates.push({
        problemId: problem.id,
        title: problem.words.symptom,
        advice,
        severity,
        confidence,
        fixability: chosen.fixability,
        score: severity * confidence * chosen.fixability * rel,
        state: "todo",
        before: null,
        after: null,
        undo: null,
        doneAt: null,
        windowSeconds: null,
        meta: { problem, fix: chosen.fix, causeKey: causeId, fixIndex: chosen.index },
        tier: priorityTier(problem),
        relevance: rel,
      });
    }

    // Fixed order first, then score. An exact tie goes to the more relevant problem and only then to
    // the id, so a replay gives the same answer every time.
    candidates.sort((a, b) => b.tier - a.tier || (Math.abs(b.score - a.score) > 1e-9 ? b.score - a.score : 0) || b.relevance - a.relevance || a.problemId.localeCompare(b.problemId));
    // Hysteresis: the card in front of the volunteer stays until something in a higher tier arrives
    // or another problem scores at least 25% higher.
    if (currentKey !== null) {
      const at = candidates.findIndex((c) => c.problemId === currentKey);
      const top = candidates[0];
      const cur = candidates[at];
      if (at > 0 && top && cur && top.tier <= cur.tier && top.score < cur.score * SWITCH_FACTOR) {
        candidates.splice(at, 1);
        candidates.unshift(cur);
      }
    }

    // While a fix is being checked, or in the quiet after a big move, only feedback gets through:
    // a ring gets worse in seconds, so it cannot wait for a check or a cool-down to run out.
    const restricted = flight !== null || timeSeconds < coolingUntil;
    const pool = restricted ? candidates.filter((c) => c.meta.problem.family === "feedback") : candidates;
    const offered = !trustedEnough ? [] : pool.slice(0, queueSize);
    queue = offered.map((c) => {
      const card: Card = { problemId: c.problemId, title: c.title, advice: c.advice, severity: c.severity, confidence: c.confidence, fixability: c.fixability, score: c.score, state: c.state, before: c.before, after: c.after, undo: c.undo, doneAt: c.doneAt, windowSeconds: c.windowSeconds };
      return card;
    });
    queueMeta = new Map(offered.map((c) => [c.problemId, c.meta]));
    const front = queue[0];
    if (front && front.problemId !== currentKey) {
      // Logged once each time a problem comes to the front. The next time it comes back it is said with another verb.
      log.push({ timeSeconds, kind: "advised", problemId: front.problemId, text: front.advice.instruction });
      frontSince = timeSeconds;
      shownCount.set(front.problemId, (shownCount.get(front.problemId) ?? 0) + 1);
    }
    currentKey = front?.problemId ?? null;
  }

  function snapshot(): DecisionState {
    const cards: Card[] = [];
    if (flight) cards.push({ ...flight.card, state: "checking" });
    cards.push(...recent);
    cards.push(...queue);
    let status: DecisionState["status"] = "quiet";
    let headline = "Sounding good";
    let note = "Nothing to fix. Keep an eye on the meters.";
    if (flight && queue.length > 0) {
      // Feedback came up while a change was being checked. It comes first.
      status = "advice";
      headline = (queue[0] as Card).title;
      note = "Deal with this first. Etí will check your last change afterwards if it can.";
    } else if (flight) {
      status = "checking";
      headline = "Checking your change";
      note = "Etí is listening to see if it helped.";
    } else if (confidenceNow < 0.5) {
      status = "unsure";
      headline = "Etí is not sure right now";
      note = "The listening is not clear enough to give advice. Check the phone is steady and uncovered.";
    } else if (queue.length > 0) {
      status = "advice";
      const n = queue.length;
      headline = (queue[0] as Card).title;
      note = n === 1 ? "One thing to fix." : `${n} things to fix. Start with the first.`;
    } else if (now < coolingUntil) {
      status = "cooling";
      headline = "Give it a moment";
      note = "Let the room settle after that change before the next one.";
    } else if (recent.some((c) => c.state === "worse")) {
      headline = "That made it worse";
      note = "Put it back, then Etí will suggest something else.";
    }
    return { status, headline, note, cards, noKnob: [...noKnob], log: [...log] };
  }

  return {
    update(input) {
      compute(input);
      last = snapshot();
      return last;
    },
    didIt(timeSeconds) {
      const card = queue[0];
      if (!card) return last;
      const meta = queueMeta.get(card.problemId);
      if (!meta) return last;
      if (flight) {
        // Only a feedback card is offered during a check. Acting on it ends that check, because two
        // changes at once cannot be told apart; the earlier fix is left as Couldn't tell, not tried.
        if (meta.problem.family !== "feedback") return last;
        const interrupted: Card = { ...flight.card, state: "unclear" };
        log.push({ timeSeconds, kind: "result", problemId: interrupted.problemId, text: interrupted.advice.instruction, result: "unclear", before: null, after: null });
        recent.unshift(interrupted);
        recentUntil.set(interrupted.problemId, timeSeconds + resultShown);
        flight = null;
      }
      const { verify } = meta.problem;
      // Big moves are slower to be heard, so they get the longer settle. The check and the settle are one window.
      const big = (meta.fix.amount_db ?? 0) >= BIG_MOVE_DB || meta.fix.control === "channel.fader" || meta.fix.control === "main.fader" || meta.fix.control === "sub.level";
      const settle = big ? bigMove : smallMove;
      // The check waits for the meter to catch up with the change, or the after reading would be a half-moved number.
      const window = checkWindow(settle, verify.metric);
      const before = beforeReading(verify.metric, timeSeconds);
      flight = {
        card: { ...card, state: "checking", doneAt: timeSeconds, windowSeconds: window, before },
        problem: meta.problem,
        fix: meta.fix,
        causeKey: meta.causeKey,
        fixIndex: meta.fixIndex,
        startedAt: timeSeconds,
        endsAt: timeSeconds + window,
        before,
        moment: lastMoment,
        momentChanged: false,
        programLost: false,
        levelBefore: beforeReading("level.dbfs", timeSeconds),
        levelSwing: beforeSwing("level.dbfs", timeSeconds),
      };
      coolingUntil = Math.max(coolingUntil, timeSeconds + window);
      log.push({ timeSeconds, kind: "done", problemId: card.problemId, text: card.advice.instruction });
      queue = [];
      queueMeta = new Map();
      currentKey = null;
      last = snapshot();
      return last;
    },
    undone(timeSeconds) {
      const worse = recent.find((c) => c.state === "worse");
      if (!worse) return last;
      recent = recent.map((c) => (c === worse ? { ...c, state: "undone" as const } : c));
      log.push({ timeSeconds, kind: "undone", problemId: worse.problemId, text: worse.undo?.instruction ?? "Put it back" });
      coolingUntil = Math.max(coolingUntil, timeSeconds + bigMove);
      last = snapshot();
      return last;
    },
    skip(problemId, timeSeconds) {
      mutedUntil.set(problemId, timeSeconds + mutedFor);
      log.push({ timeSeconds, kind: "skipped", problemId, text: "Skipped" });
      queue = queue.filter((c) => c.problemId !== problemId);
      if (currentKey === problemId) currentKey = null;
      last = snapshot();
      return last;
    },
    state: () => last,
    // A new moment is a new band sound, so what the last move showed no longer holds.
    move: () => (lastMove && lastMove.moment === knownMoment ? lastMove.measure : null),
    reset() {
      lastMove = null;
      heldSince = new Map();
      gateOpenedAt = null;
      rang = new Map();
      tried = new Map();
      knownMoment = null;
      mutedUntil = new Map();
      shownCount = new Map();
      history = [];
      lastSample = -Infinity;
      queue = [];
      queueMeta = new Map();
      flight = null;
      recent = [];
      recentUntil = new Map();
      coolingUntil = 0;
      log = [];
      noKnob = [];
      currentKey = null;
      last = { status: "quiet", headline: "Listening", note: "Nothing to fix.", cards: [], noKnob: [], log: [] };
    },
  };
}
