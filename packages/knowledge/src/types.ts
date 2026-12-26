import type { Instrument, Moment } from "@eti/ml";

/**
 * The shape of one problem in the bank. Each problem is a YAML file in problems/, checked against
 * this by validate.ts in CI, then compiled to bank.generated.json for the app. See docs/problem-bank.md.
 */

export const FAMILIES = ["feedback", "low-end", "tone", "voices", "balance", "dynamics", "level", "room", "system"] as const;
export type Family = (typeof FAMILIES)[number];

/** Every entry starts as a draft. Daniel changes it to "reviewed" by hand after checking it against his experience. */
export type ReviewStatus = "draft-needs-daniel-review" | "reviewed";

export type Compare = { gt?: number; gte?: number; lt?: number; lte?: number };

/** A test over what the engine has measured. An unmeasured value never satisfies a test. */
export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | ({ metric: string } & Compare)
  | { flag: string }
  | { moment: Moment[] }
  | { instrument: Instrument; present: boolean }
  /** The rest of the `all` list has held this many seconds. Handled by the decision layer, not the evaluator. */
  | { persists_s: number };

export interface Severity {
  /** 1 minor, 2 noticeable, 3 hurts the service, 4 urgent. */
  base: 1 | 2 | 3 | 4;
  raise_if?: Condition[];
  lower_if?: Condition[];
}

export interface Cause {
  id: string;
  /** Short plain words, shown when the cause is worth naming. */
  label: string;
  /** Absent on the fallback cause, which is last and always matches. */
  when?: Condition;
}

export const CONTROLS = [
  "channel.eq",
  "channel.fader",
  "channel.gain",
  "channel.lowcut",
  "channel.mute",
  "channel.compressor",
  "channel.gate",
  "channel.monitor_send",
  "sub.level",
  "main.fader",
  "main.geq",
  "physical.mic_position",
  "physical.mic_technique",
  "physical.cable",
  "physical.speaker",
  "physical.room",
] as const;
export type ControlId = (typeof CONTROLS)[number];

export const ACTIONS = ["cut", "boost", "down", "up", "mute", "turn_on", "check", "move_away", "move_closer", "ask"] as const;
export type ActionId = (typeof ACTIONS)[number];

/** Raises something. The engine refuses these while feedback is ringing or building. */
export const RAISING_ACTIONS: readonly ActionId[] = ["boost", "up"];

/**
 * The names a problem uses for "the channel of". Each stands for a group of real inputs from the
 * setup catalogue (see ROLE_GROUPS in roles.ts): "kit" is any drum input, "guitar" any guitar.
 */
export const CHANNEL_ROLES = [
  /** The one main voice: the pastor and the lead singer both use it. */
  "main-voice",
  "backing",
  "choir",
  "kit",
  "talking",
  "perc",
  "keys",
  "organ",
  "bass",
  "guitar",
  "violin",
  "horns",
  /** The mic most likely to ring for the present moment: the main voice, or the choir in a choir moment. */
  "likely_mic",
  /** The input that is most prominent in the band right now. */
  "dominant_instrument",
  /** The part the level reader hears well over the singer. */
  "loud_part",
  /** The part that carries most of the warmth, body or clarity zone, when the level reader can tell. */
  "warmth_part",
  "body_part",
  "clarity_part",
] as const;
export type ChannelRole = (typeof CHANNEL_ROLES)[number];

export interface Fix {
  control: ControlId;
  action: ActionId;
  channel_of?: ChannelRole;
  freq_hz?: number;
  amount_db?: number;
  /** An extra short sentence, for physical fixes that have no number. */
  hint?: string;
}

export interface Avoid {
  /** A control id or a prefix of one ("channel.eq"). */
  control: string;
  action: ActionId;
  below_hz?: number;
  above_hz?: number;
}

export interface Verify {
  metric: string;
  expect: "drop" | "rise";
  /** How far the metric should move, in the metric's own unit. */
  by: number;
  /** Why this metric stands in for the real one, when the real one cannot be driven or settles too slowly to check a fix. */
  note?: string;
}

export interface Words {
  /** The one-line problem, said first: "The sound is muddy". */
  symptom: string;
  /** The reason, one sentence, shown under the instruction. */
  why: string;
  /** What this means, for the Learn screen. */
  means: string;
  /** Why it matters, for the Learn screen. */
  matters: string;
  /** Don't overdo it, for the Learn screen. */
  careful: string;
}

export interface Problem {
  id: string;
  name: string;
  family: Family;
  status: ReviewStatus;
  /**
   * False when one phone in the seats cannot measure this yet. The entry is still written down, so the
   * Learn screen and a later version can use it, but the engine never raises it. `unmeasured_reason` says why.
   */
  measurable: boolean;
  unmeasured_reason?: string;
  detect: { all: Condition[]; confidence_min: number };
  severity: Severity;
  causes: Cause[];
  /** Fixes by cause id, best first. */
  fixes: Record<string, Fix[]>;
  avoid?: Avoid[];
  verify: Verify;
  words: Words;
}

export interface Combination {
  id: string;
  note: string;
  kind: "suppress" | "merge_cause" | "no_raise_while" | "no_raise_after_ring";
  /** suppress: when `when_active` are all active, `suppress` problems are not offered. */
  when_active?: string[];
  /** suppress: the same, but any one of these is enough, and it counts as soon as it holds, before it has lasted long enough to be advised. */
  when_any_active?: string[];
  suppress?: string[];
  /** merge_cause: when both are active with this cause, only the first problem's fix is offered. */
  problems?: string[];
  cause?: string;
  /** no_raise_while: while any of these is active, raising fixes are refused. */
  while_any_active?: string[];
  /**
   * no_raise_after_ring: for `for_s` seconds after any of `after_clears` stops being active, a fix that
   * raises the main fader or the channel that rang is refused. A ring that has just stopped comes back
   * at the same gain.
   */
  after_clears?: string[];
  for_s?: number;
}
