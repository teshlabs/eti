import { createDecider, upgradeMoment, type Card } from "@eti/engine";
import { RAISING_ACTIONS, type ChannelInfo, type MixContext, type Situation } from "@eti/knowledge";
import { getProfile } from "@eti/mixers";
import type { Moment } from "@eti/ml";

/** Situations written before a moment was retired keep their words; they are read as the app reads saved services. */
function momentOf(s: EvalSituation): Moment {
  return upgradeMoment(s.moment) ?? "silence-crowd";
}

/**
 * Scores the advice engine against a set of written-down situations (docs/eval/situations.json).
 * Each situation says what the room sounds like and what the right first answer is. The answers
 * start as drafts ("needs Daniel's answer"); Daniel's own answer, when he gives one, replaces the
 * draft and is what the headline agreement figure is measured against.
 */

export interface Expected {
  problem: string | null;
  control?: string;
  action?: string;
}

export interface EvalSituation {
  id: string;
  title: string;
  plain: string;
  moment: Moment;
  mixer: string;
  channels: string[];
  gear: { geq: boolean; subAux: boolean; comp: boolean };
  /** Stage monitors the church counted in Setup. Default 2, the usual small stage. */
  stageMonitors?: number;
  seconds: number;
  confidence: number;
  momentConfirmed: boolean;
  metrics: Record<string, number | null>;
  flags: Record<string, boolean>;
  instruments: Record<string, boolean | null>;
  expected: Expected;
  why: string;
  /** Where a decided expectation comes from, such as "answers.md item 10". Absent on a draft. */
  source?: string;
  /** Daniel's answer. Null until he gives one. */
  daniel: Expected | null;
  status: string;
}

export interface Outcome {
  id: string;
  /** What the engine would tell the volunteer first, or null for "nothing to change". */
  answer: { problem: string; control: string; action: string; amountDb: number | null; instruction: string } | null;
  /** Every card shown at any point, to check safety on all of them and not only the first. */
  shown: Card[];
  unsafe: string[];
}

export interface Report {
  total: number;
  /** Situations Daniel has answered. */
  answered: number;
  /** Agreement with Daniel on those he answered, or null while none are. */
  agreementWithDaniel: number | null;
  /** Agreement with the draft expectations across all situations. */
  agreementWithDraft: number;
  /** Count of recommendations that broke a safety rule. Must be zero. */
  unsafe: number;
  rows: { id: string; title: string; got: string; want: string; agree: boolean; draftOnly: boolean; unsafe: string[] }[];
}

function context(s: EvalSituation): MixContext {
  const profile = getProfile(s.mixer);
  if (!profile) throw new Error(`Situation ${s.id}: unknown mixer ${s.mixer}`);
  const channels: ChannelInfo[] = s.channels.map((role, i) => ({ n: i + 1, role, name: role }));
  return { profile, channels, gear: s.gear, moment: momentOf(s), stageMonitors: s.stageMonitors ?? 2 };
}

function situationOf(s: EvalSituation): Situation {
  return { metrics: s.metrics, flags: s.flags, moment: momentOf(s), instruments: s.instruments };
}

/** Rules no advice may break, whatever the draft answer says. */
export function safetyProblems(card: Card, s: EvalSituation, ctx: MixContext): string[] {
  const problems: string[] = [];
  const { fix } = card.advice;
  const raising = RAISING_ACTIONS.includes(fix.action);
  if (raising && (s.flags["feedback.ringing"] || s.flags["feedback.building"])) problems.push("raises something while a tone is ringing or building");
  if (raising && s.flags["level.clipping"] && (fix.control === "main.fader" || fix.control === "channel.gain")) problems.push("turns up while the system is distorting");
  if (card.advice.amountDb !== null && card.advice.amountDb > ctx.profile.stepLimitDb + 1e-9) problems.push(`amount ${card.advice.amountDb} dB is over the mixer's step limit`);
  if (fix.channel_of && card.advice.channel === null) problems.push(`touches a ${fix.channel_of} channel this church does not have`);
  if (s.confidence < 0.5) problems.push("advises while the listening cannot be trusted");
  if (card.advice.instruction.length === 0) problems.push("has no instruction");
  return problems;
}

/** Plays the situation to the engine one second at a time, as the live screen would, and reads the first card. */
export function runSituation(s: EvalSituation): Outcome {
  const ctx = context(s);
  const decider = createDecider();
  const shown = new Map<string, Card>();
  let state = decider.state();
  for (let t = 0; t < s.seconds; t++) {
    state = decider.update({ timeSeconds: t, situation: situationOf(s), context: ctx, confidence: s.confidence, momentConfirmed: s.momentConfirmed });
    for (const c of state.cards) if (c.state === "todo") shown.set(`${c.problemId}|${c.advice.fix.control}|${c.advice.fix.action}`, c);
  }
  const first = state.cards.find((c) => c.state === "todo") ?? null;
  const unsafe = [...shown.values()].flatMap((c) => safetyProblems(c, s, ctx).map((p) => `${c.problemId}: ${p}`));
  return {
    id: s.id,
    answer: first ? { problem: first.problemId, control: first.advice.fix.control, action: first.advice.fix.action, amountDb: first.advice.amountDb, instruction: first.advice.instruction } : null,
    shown: [...shown.values()],
    unsafe,
  };
}

function same(got: Outcome["answer"], want: Expected): boolean {
  if (want.problem === null) return got === null;
  if (got === null) return false;
  return got.problem === want.problem && (want.control === undefined || got.control === want.control) && (want.action === undefined || got.action === want.action);
}

function describe(a: { problem: string | null; control?: string | undefined; action?: string | undefined } | null): string {
  if (a === null || a.problem === null) return "say nothing";
  return [a.problem, a.control, a.action].filter(Boolean).join(" / ");
}

export function scoreEval(situations: readonly EvalSituation[], run: (s: EvalSituation) => Outcome = runSituation): Report {
  const rows: Report["rows"] = [];
  let answered = 0;
  let agreeDaniel = 0;
  let agreeDraft = 0;
  let unsafe = 0;
  for (const s of situations) {
    const outcome = run(s);
    const draft = same(outcome.answer, s.expected);
    const want = s.daniel ?? s.expected;
    const agree = s.daniel ? same(outcome.answer, s.daniel) : draft;
    if (draft) agreeDraft++;
    if (s.daniel) {
      answered++;
      if (agree) agreeDaniel++;
    }
    unsafe += outcome.unsafe.length;
    rows.push({ id: s.id, title: s.title, got: describe(outcome.answer), want: describe(want), agree, draftOnly: !s.daniel, unsafe: outcome.unsafe });
  }
  return {
    total: situations.length,
    answered,
    agreementWithDaniel: answered > 0 ? agreeDaniel / answered : null,
    agreementWithDraft: situations.length > 0 ? agreeDraft / situations.length : 0,
    unsafe,
    rows,
  };
}

export function formatEvalReport(r: Report): string {
  const lines: string[] = [];
  for (const row of r.rows) {
    const mark = row.agree ? "ok  " : "DIFF";
    lines.push(`${mark} ${row.id}  ${row.title}`);
    if (!row.agree) lines.push(`       engine: ${row.got}\n       wanted: ${row.want}${row.draftOnly ? "  (draft, not yet Daniel's answer)" : ""}`);
    for (const u of row.unsafe) lines.push(`       UNSAFE: ${u}`);
  }
  lines.push("");
  lines.push(`${r.total} situations, ${r.answered} answered by Daniel.`);
  lines.push(`Agreement with Daniel: ${r.agreementWithDaniel === null ? "not measurable yet (no answers)" : `${(r.agreementWithDaniel * 100).toFixed(0)}%`}`);
  lines.push(`Agreement with the draft answers: ${(r.agreementWithDraft * 100).toFixed(0)}%`);
  lines.push(`Unsafe recommendations: ${r.unsafe}`);
  return lines.join("\n");
}
