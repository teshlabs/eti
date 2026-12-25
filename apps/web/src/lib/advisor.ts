import { BALANCE_GROUPS, STAGE_SHARE, createBalanceTracker, createDecider, createProgramGate, createSituationBuilder, dominantRole, heardGroups, voiceHeard, type AmbientFloor, type GuardIssue, type ProgramGateState, type BalanceGroup, type BalanceMethod, type BalanceReading, type BalanceTemplates, type DecisionState, type InstrumentState, type MomentState, type AnalysisFrame, type Decider, type VoiceLevelReading } from "@eti/engine";
import { canonicalRole, ROLE_GROUPS, type MixContext } from "@eti/knowledge";
import { profileFor, type MixerRecord } from "./mixer-setup";
import type { RoomRecord } from "./room-store";
import type { Activity, Moment } from "@eti/ml";

/**
 * Joins the engine's situation builder and decision layer to what the app knows about the church:
 * the mixer and its channels, the room from the soundcheck, the phone's calibration and the
 * hearing dose. Everything here runs on the phone; with no network it gives the same advice.
 */

export interface AdvisorInput {
  frame: AnalysisFrame;
  moment: MomentState | null;
  instruments: readonly InstrumentState[] | null;
  /** The recogniser's room check on its latest frame (music, speech, room noise or silence), or null without one. */
  heard?: Activity | null;
  offsetDb: number | null;
  doseFraction: number;
  room: RoomRecord | null;
  mixer: MixerRecord;
  /** What this church calls the main speakers. */
  mainWord?: string;
  /** What the band sounds like in this room, taught in the line check. Null or missing: balance says Not sure. */
  balance?: BalanceTemplates | null;
  /**
   * Whether every part of the balance estimate may drive advice (the developer switch). Off, only the calls measured
   * reliable may (clearCalls): keys and bass, in a song, on a trusted reading of a taught band.
   */
  balanceAdvice?: boolean;
  /** How the balance is heard; see BalanceMethod. Missing: the fine fit, falling back to the older ways when the templates predate it. */
  balanceMethod?: BalanceMethod;
  /** The level reader's latest reading of the singer against the band, or null or missing without one. */
  voiceLevel?: VoiceLevelReading | null;
  /**
   * Balance with nothing taught, from the light splitter (lib/splitter.ts), when its switch is on. Used
   * only when no band was taught, so a church that did the line check keeps exactly what it has.
   */
  builtIn?: BalanceReading | null;
}

export interface AdvisorOptions {
  /** Called when a volunteer move taught Etí a little more about an input, with the templates to save. */
  onBalanceLearned?: (templates: BalanceTemplates) => void;
}

/** Seconds after "I did it" to wait for the move to settle before the after-spectrum is read. */
const SETTLE_SECONDS = 10;

/** The balance group a channel role belongs to, or null for a role balance does not track. */
export function balanceGroupOf(role: string): BalanceGroup | null {
  const canon = canonicalRole(role);
  for (const [group, roles] of Object.entries(ROLE_GROUPS)) {
    if (roles.includes(canon) && (BALANCE_GROUPS as readonly string[]).includes(group)) return group as BalanceGroup;
  }
  return null;
}

/**
 * The parts whose level calls are right often enough to say out loud, and the moments they were measured in.
 * Measured with tools/replay balance-eval on real solo recordings mixed at known gains through a simulated
 * hall with crowd noise (60 trials, the app's fine fit, 19 Dec 2026), a call 2 dB past where a part
 * belongs in a song was right: keys 88% turn down and 82% bring up; bass 88% and 100%. Drums only 73% and
 * 60%, so drums wait. Every other part waits too until it is measured.
 */
export const CALL_GROUPS: readonly BalanceGroup[] = ["keys", "bass"];

/**
 * The stage check in rehearsal (lib/stage-check-run.ts) showed most of what the seats hear comes straight off
 * the stage, so a room too loud for the moment is sent to the monitors and the drummer before the main. One
 * live main move is measured too (engine measure-move.ts) but never decides this: on the church simulator a
 * song moves 3 to 4 dB by itself within seconds, as much as the move.
 */
export function stageDominant(room: RoomRecord | null): boolean {
  const share = room?.stage?.paShare;
  return typeof share === "number" && share <= STAGE_SHARE;
}

/**
 * The parts whose built-in calls (from the light splitter, nothing taught) are right often enough to say out
 * loud: at least 85% on songs, halls and phones the splitter never trained on (the plan's bar). None has
 * passed yet, so none speaks; the developer switch lets every part through for checking on a real phone.
 */
export const BUILTIN_CALL_GROUPS: readonly BalanceGroup[] = [];
const CALL_MOMENTS: readonly Moment[] = ["praise", "worship"];

/**
 * The part of a balance reading Etí may act on by default: a trusted reading, in a song, and only for the
 * parts in CALL_GROUPS. Everything else in it reads as unknown, so no other balance card can fire.
 */
export function clearCalls(reading: BalanceReading | null, moment: Moment | null, groups: readonly BalanceGroup[] = CALL_GROUPS): BalanceReading | null {
  if (reading === null || !reading.trusted || moment === null || !CALL_MOMENTS.includes(moment)) return null;
  const relativeDb: BalanceReading["relativeDb"] = {};
  const offDb: BalanceReading["offDb"] = {};
  let dominant: BalanceReading["dominant"] = null;
  for (const g of BALANCE_GROUPS) {
    const keep = groups.includes(g);
    offDb[g] = keep ? (reading.offDb[g] ?? null) : null;
    if (keep && reading.relativeDb[g] !== undefined) relativeDb[g] = reading.relativeDb[g];
    const off = offDb[g];
    if (keep && off !== null && off !== undefined && off > 0 && (dominant === null || off > dominant.overDb)) dominant = { group: g, overDb: off };
  }
  return { ...reading, relativeDb, offDb, dominant };
}

/** The groups with a trusted balance estimate: the dominant one and any group the reading has put a number on. */
function trustedGroups(reading: BalanceReading): string[] {
  return Object.keys(reading.relativeDb);
}

export interface Advisor {
  /** Feed the newest frame. Readings are taken about once a second, however often frames arrive. */
  update(input: AdvisorInput): DecisionState;
  didIt(timeSeconds: number): DecisionState;
  undone(timeSeconds: number): DecisionState;
  skip(problemId: string, timeSeconds: number): DecisionState;
  state(): DecisionState;
  /** The latest balance reading, or null when the band has not been taught or the estimate is not ready. */
  balanceReading(): BalanceReading | null;
  /** Whether there is a service to judge: false is "Nothing playing", with the raw readings still shown as room noise. */
  program(): ProgramGateState;
  /** The ambient floor the gate keeps, shared with the clarity measure so quiet means the same thing to both. */
  floor: AmbientFloor;
  /** Guard issues the engine adds to the signal's own: thumps with no voice are the phone being handled. */
  extraGuardIssues(): GuardIssue[];
  /** The measured values the last decision read, by metric id, for Show numbers. Empty before the first reading. */
  metrics(): Readonly<Record<string, number | null | undefined>>;
  reset(): void;
}

/** The parts the level reader points at, as the roles a fix can name. */
export function levelParts(reading: VoiceLevelReading | null): NonNullable<MixContext["levelParts"]> {
  const out: NonNullable<MixContext["levelParts"]> = {};
  if (reading?.loud) out.loud_part = reading.loud.role;
  const zones = [["warmth", "warmth_part"], ["body", "body_part"], ["clarity", "clarity_part"]] as const;
  for (const [zone, role] of zones) {
    const c = reading?.culprits?.[zone];
    if (c && c.pastShare > 0) out[role] = c.role;
  }
  return out;
}

export function mixContext(mixer: MixerRecord, moment: MomentState | null, instruments: readonly InstrumentState[] | null, mainWord?: string, loudest?: string | null, trusted: readonly string[] = []): MixContext {
  const heard = heardGroups(instruments, trusted);
  const voice = voiceHeard(instruments);
  return {
    // Advice names an input only while the recogniser hears it or its balance is trusted.
    ...(heard !== undefined ? { heard } : {}),
    ...(voice !== undefined ? { voiceHeard: voice } : {}),
    profile: profileFor(mixer),
    channels: mixer.channels,
    gear: mixer.gear,
    stageMonitors: mixer.monitorFeeds.length,
    monitorFeeds: mixer.monitorFeeds,
    subFeed: mixer.subFeed,
    moment: moment?.moment ?? null,
    // The taught balance names the loud input exactly; the recogniser's class scores are the fallback.
    dominantRole: loudest ?? dominantRole(instruments),
    ...(mainWord ? { mainWord } : {}),
  };
}

export function createAdvisor(decider: Decider = createDecider(), options: AdvisorOptions = {}): Advisor {
  const builder = createSituationBuilder();
  const gate = createProgramGate();
  let extraIssues: GuardIssue[] = [];
  let lastMetrics: Readonly<Record<string, number | null | undefined>> = {};
  let method: BalanceMethod = "fine";
  let tracker = createBalanceTracker(undefined, { method });
  let lastTime = -Infinity;
  let givenTemplates: BalanceTemplates | null = null;
  let reading: ReturnType<typeof tracker.update> = null;
  /** A fader move the volunteer says they made, waiting for the room to settle before it teaches a template. */
  let pending: { group: BalanceGroup; gainDb: number; before: number[]; due: number } | null = null;

  function learnPending(t: number): void {
    if (pending === null || t < pending.due) return;
    const after = tracker.recentPower();
    const move = pending;
    pending = null;
    if (after !== null && tracker.learnFromMove(move.group, move.gainDb, move.before, after)) options.onBalanceLearned?.(tracker.templates());
  }

  return {
    update(input) {
      const t = input.frame.timeSeconds;
      // The balance estimate wants every frame, not the one-a-second the decision layer takes.
      const templates = input.balance ?? null;
      const wantMethod = input.balanceMethod ?? "fine";
      if (wantMethod !== method) {
        // A new tracker starts its window empty, so the two ways never mix frames in one reading.
        method = wantMethod;
        tracker = createBalanceTracker(templates ?? undefined, { method });
        givenTemplates = templates;
        reading = null;
        pending = null;
      }
      if (templates !== givenTemplates) {
        givenTemplates = templates;
        tracker.setTemplates(templates ?? { version: 1, noisePower: [], inputs: [] });
      }
      if (templates !== null) {
        reading = tracker.update(t, input.frame.bands.levelsDb, input.moment?.moment ?? null, input.instruments, input.frame.bands.fastLevelsDb, input.frame.bands.fineLevelsDb) ?? reading;
        learnPending(t);
      } else {
        reading = input.builtIn ?? null;
      }
      // The gate reads every 100 ms of level the frame carries, however often frames arrive.
      const program = gate.update({
        timeSeconds: t,
        leqFramesDbfs: input.frame.leqFramesDbfs,
        excluded: input.frame.guard.issues.includes("clipping") || input.frame.guard.issues.includes("handling"),
        moment: input.moment?.moment ?? null,
        momentConfirmed: input.moment?.status === "confirmed" || input.moment?.status === "manual",
        instruments: input.instruments,
        heard: input.heard ?? null,
      });
      // The decision layer counts in seconds; a faster feed would only make every wait shorter than it says.
      if (t - lastTime < 1) return decider.state();
      lastTime = t;
      // The developer switch hands every part to the advice; by default only the calls measured reliable go through.
      const usable = input.balanceAdvice === true ? reading : clearCalls(reading, input.moment?.moment ?? null, templates === null ? BUILTIN_CALL_GROUPS : CALL_GROUPS);
      const context: MixContext = { ...mixContext(input.mixer, input.moment, input.instruments, input.mainWord, usable?.trusted && usable.dominant ? usable.dominant.group : null, usable?.trusted ? trustedGroups(usable) : []), levelParts: levelParts(input.voiceLevel ?? null) };
      const situation = builder.update({
        frame: input.frame,
        moment: input.moment?.moment ?? null,
        instruments: input.instruments,
        balance: usable,
        // The recogniser's speech rhythm is not passed on yet, so the speech-clarity rule that needs it stays quiet.
        speechModulation: null,
        offsetDb: input.offsetDb,
        doseFraction: input.doseFraction,
        room: input.room?.summary ?? null,
        mixerKind: context.profile.kind,
        gearGeq: input.mixer.gear.geq,
        programPresent: program.programPresent,
        voiceLevel: input.voiceLevel ?? null,
        // Measuring the move: the stage check in rehearsal showed the loudness comes off the stage.
        stageDominant: stageDominant(input.room),
      });
      lastMetrics = situation.metrics;
      // Low thumps with no voice and no kit to explain them are a hand on the phone: the guard's call, "Try not to knock the phone".
      const handling = situation.flags["guard.handling_thumps"] === true && !input.frame.guard.issues.includes("handling");
      extraIssues = handling ? ["handling"] : [];
      return decider.update({
        timeSeconds: t,
        situation,
        context,
        confidence: handling ? Math.min(0.2, input.frame.guard.confidence) : input.frame.guard.confidence,
        guardIssues: handling ? [...input.frame.guard.issues, "handling"] : input.frame.guard.issues,
        // A moment a person set, or one the tracker has held long enough, is firm enough to act on.
        momentConfirmed: input.moment?.status === "confirmed" || input.moment?.status === "manual",
      });
    },
    didIt(t) {
      // Only a fader move says how much one input changed, so only it can teach a template.
      const card = decider.state().cards[0];
      const fix = card?.advice.fix;
      const before = tracker.recentPower();
      if (card && fix && fix.control === "channel.fader" && card.advice.channel && card.advice.amountDb !== null && before !== null) {
        const group = balanceGroupOf(card.advice.channel.role);
        if (group !== null) pending = { group, gainDb: fix.action === "down" ? -card.advice.amountDb : card.advice.amountDb, before, due: t + SETTLE_SECONDS };
      }
      return decider.didIt(t);
    },
    undone: (t) => decider.undone(t),
    skip: (id, t) => decider.skip(id, t),
    state: () => decider.state(),
    balanceReading: () => reading,
    floor: gate.floor,
    program: () => gate.state(),
    extraGuardIssues: () => extraIssues,
    metrics: () => lastMetrics,
    reset() {
      lastMetrics = {};
      builder.reset();
      gate.reset();
      extraIssues = [];
      decider.reset();
      tracker.reset();
      reading = null;
      pending = null;
      lastTime = -Infinity;
    },
  };
}
