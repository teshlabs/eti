import { MAX_AMOUNT_DB, PROBLEMS, RAISING_ACTIONS, buildAdvice, checkFix, resolveChannel, type ChannelInfo, type Fix, type MixContext } from "@eti/knowledge";
import { getProfile } from "@eti/mixers";
import type { BrainRequest } from "./request";

/**
 * The reasoner may rank and explain. It may not invent. Every recommendation it returns is checked
 * here against the problem bank and the church's real mixer, and anything that does not hold is
 * dropped, with the reason kept so a prompt change can be judged by what it got wrong.
 *
 * A recommendation survives only if it
 *   - names a problem the engine has measured and is holding,
 *   - uses a control and action that problem's own fix list offers,
 *   - is possible on this mixer with this gear and these channels,
 *   - does not raise anything while a mic is ringing or about to,
 *   - and its amount is brought inside the mixer's step limit.
 * What goes back to the app is the bank's own fix, made into words by the same sentence builder the
 * app uses without the network, so a Worker answer and an offline answer read alike.
 */

export interface ModelRecommendation {
  problem: string;
  control: string;
  action: string;
  channelRole?: string | null | undefined;
  freqHz?: number | null | undefined;
  amountDb?: number | null | undefined;
  reason?: string | null | undefined;
}

export interface GroundedRecommendation {
  rank: number;
  problem: string;
  cause: string;
  control: string;
  action: string;
  channel: ChannelInfo | null;
  freqHz: number | null;
  amountDb: number | null;
  instruction: string;
  /** The bank's reason, always; the model's own words are in `note` and only when clean. */
  reason: string;
  note: string | null;
}

export interface Dropped {
  problem: string;
  control: string;
  action: string;
  why: string;
}

export const MAX_RECOMMENDATIONS = 3;
const NOTE_LIMIT = 160;

/** Plain words only: no links, no markup, no control characters, one short line. */
export function cleanNote(text: string | null | undefined): string | null {
  if (typeof text !== "string") return null;
  // Control characters become spaces; a regular expression for them trips the linter, so it is a plain loop.
  const flat = Array.from(text, (ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? " " : ch))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  if (flat.length === 0 || /https?:|www\.|[<>`{}]|\bhttp/i.test(flat)) return null;
  return flat.length > NOTE_LIMIT ? flat.slice(0, NOTE_LIMIT - 1).replace(/[ ,;:]+\S*$/, "") + "." : flat;
}

export function contextOf(request: BrainRequest): MixContext {
  const profile = getProfile(request.mixer.profileId);
  if (!profile) throw new Error("Unknown mixer profile");
  const channels: ChannelInfo[] = request.mixer.channels.map((c) => ({ n: c.n, role: c.role, name: c.role }));
  return { profile, channels, gear: request.mixer.gear, moment: request.moment, stageMonitors: request.mixer.stageMonitors ?? 0 };
}

export function ground(request: BrainRequest, proposed: readonly ModelRecommendation[]): { accepted: GroundedRecommendation[]; dropped: Dropped[] } {
  const ctx = contextOf(request);
  const ringing = request.flags["feedback.ringing"] === true || request.flags["feedback.building"] === true;
  const accepted: GroundedRecommendation[] = [];
  const dropped: Dropped[] = [];
  const seen = new Set<string>();

  for (const rec of proposed) {
    const drop = (why: string): void => void dropped.push({ problem: rec.problem, control: rec.control, action: rec.action, why });

    if (!request.active.some((a) => a.problem === rec.problem)) {
      drop("not a problem that was measured");
      continue;
    }
    const problem = PROBLEMS.find((p) => p.id === rec.problem);
    if (!problem) {
      drop("not in the bank");
      continue;
    }
    let found: { causeId: string; fix: Fix } | null = null;
    for (const cause of problem.causes) {
      const fix = (problem.fixes[cause.id] ?? []).find((f) => f.control === rec.control && f.action === rec.action);
      if (fix) {
        found = { causeId: cause.id, fix };
        break;
      }
    }
    if (!found) {
      drop("not a fix this problem offers");
      continue;
    }
    if (ringing && RAISING_ACTIONS.includes(found.fix.action)) {
      drop("raises something while a tone is ringing or building");
      continue;
    }
    if (problem.avoid?.some((a) => (found!.fix.control === a.control || found!.fix.control.startsWith(`${a.control}.`)) && found!.fix.action === a.action)) {
      drop("the problem itself says never to do this");
      continue;
    }

    // The amount only ever shrinks: the model may ask for less than the bank's, never more.
    const bankAmount = found.fix.amount_db;
    let amount: number | undefined = bankAmount;
    if (bankAmount !== undefined && typeof rec.amountDb === "number" && Number.isFinite(rec.amountDb)) amount = Math.max(0, Math.min(bankAmount, rec.amountDb));
    if (amount !== undefined) amount = Math.min(amount, MAX_AMOUNT_DB, ctx.profile.stepLimitDb);
    // A pitch may move a little, within a third of an octave of the bank's.
    let freq: number | undefined = found.fix.freq_hz;
    if (freq !== undefined && typeof rec.freqHz === "number" && Number.isFinite(rec.freqHz)) {
      const lo = freq / Math.pow(2, 1 / 3);
      const hi = freq * Math.pow(2, 1 / 3);
      freq = Math.max(lo, Math.min(hi, rec.freqHz));
    }
    const fix: Fix = { ...found.fix, ...(amount === undefined ? {} : { amount_db: amount }), ...(freq === undefined ? {} : { freq_hz: Math.round(freq) }) };

    const check = checkFix(fix, ctx);
    if (!check.available) {
      drop(check.reason ?? "not possible on this mixer");
      continue;
    }
    const channel = fix.channel_of === undefined ? null : resolveChannel(fix.channel_of, ctx);
    if (fix.channel_of !== undefined && fix.control.startsWith("channel.") && channel === null) {
      drop("this church has no such channel");
      continue;
    }
    const key = `${rec.problem}|${fix.control}|${fix.action}`;
    if (seen.has(key)) {
      drop("said twice");
      continue;
    }
    seen.add(key);
    if (accepted.length >= MAX_RECOMMENDATIONS) {
      drop("more than three");
      continue;
    }
    const advice = buildAdvice(problem, found.causeId, fix, ctx);
    accepted.push({
      rank: accepted.length + 1,
      problem: problem.id,
      cause: found.causeId,
      control: fix.control,
      action: fix.action,
      channel,
      freqHz: fix.freq_hz ?? null,
      amountDb: advice.amountDb,
      instruction: advice.instruction,
      reason: advice.reason,
      note: cleanNote(rec.reason),
    });
  }
  return { accepted, dropped };
}
