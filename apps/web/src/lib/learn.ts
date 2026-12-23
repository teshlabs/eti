import { getProblem, type Problem } from "@eti/knowledge";
import type { Card, NoKnob } from "@eti/engine";
import type { MixerProfile } from "@eti/mixers";
import type { MeterRow, RowState } from "./rows";

/**
 * Content for the tap-to-learn screen: what a state means, why it matters, where the control is on
 * this church's mixer and how much to move it. It comes from the problem bank's own words, so what
 * the volunteer reads here is what the advice engine reasons from.
 */

export interface LearnTopic {
  stateWord: string;
  title: string;
  means: string;
  matters: string;
  /** Null when no fix applies to this state (for example Good). */
  where: { heading: string; control: "fader" | "knob" | "eq" | "switch" | "physical"; steps: string[]; highlight: string; direction: "up" | "down" } | null;
  careful: string;
  /** What this mixer will and will not do for this move, from the advice. */
  notes: string[];
  /** True when the problem is happening right now and the screen can offer to go back to the card. */
  active: boolean;
}

/** Which problem explains a meter row in each state. Rows that cannot be judged have none. */
const ROW_PROBLEMS: Record<string, Partial<Record<RowState, string>>> = {
  subs: { "Too loud": "low-end-too-heavy", "Too quiet": "low-end-too-light" },
  kick: { "Too quiet": "kick-buried" },
};

const ROW_TITLE: Record<string, string> = { subs: "Subwoofers", kick: "Kick drum" };

function controlKind(control: string): NonNullable<LearnTopic["where"]>["control"] {
  if (control.endsWith("fader") || control === "sub.level") return "fader";
  if (control === "channel.eq" || control === "main.geq") return "eq";
  if (control === "channel.gain" || control === "channel.lowcut") return "knob";
  if (control.startsWith("physical.")) return "physical";
  return "switch";
}

/** The Learn screen names the board, and the app for a desk run from a phone, so the volunteer knows which screen to open. */
function whereHeading(profile: MixerProfile): string {
  const board = profile.id.startsWith("generic") || profile.id.startsWith("other") ? "On your mixer" : `On your ${profile.brand} ${profile.model}`;
  return profile.app ? `${board}, in ${profile.app}` : board;
}

export function learnFromCard(card: Card, profile: MixerProfile): LearnTopic {
  const problem = getProblem(card.problemId);
  const words = problem?.words;
  return {
    stateWord: card.severity >= 3 ? "Fix soon" : "Worth fixing",
    title: card.title,
    means: words?.means ?? card.advice.reason,
    matters: words?.matters ?? card.advice.reason,
    where: {
      heading: whereHeading(profile),
      control: controlKind(card.advice.fix.control),
      steps: card.advice.steps,
      highlight: card.advice.channel?.name ?? "",
      direction: card.advice.fix.action === "up" || card.advice.fix.action === "boost" ? "up" : "down",
    },
    careful: words?.careful ?? "Small moves, one at a time.",
    notes: card.advice.notes,
    active: true,
  };
}

/** A row's explanation. Returns a general one for a good or unjudged row, so every row can be tapped. */
export function learnFromRow(row: MeterRow, profile: MixerProfile, cards: readonly Card[]): LearnTopic {
  const problemId = ROW_PROBLEMS[row.id]?.[row.state];
  const live = problemId === undefined ? undefined : cards.find((c) => c.problemId === problemId);
  if (live) return learnFromCard(live, profile);
  const problem = problemId === undefined ? undefined : getProblem(problemId);
  if (problem) {
    return {
      stateWord: row.state,
      title: ROW_TITLE[row.id] ?? row.name,
      means: problem.words.means,
      matters: problem.words.matters,
      where: null,
      careful: problem.words.careful,
      notes: [],
      active: false,
    };
  }
  return {
    stateWord: row.state,
    title: row.name,
    means: row.note ?? (row.state === "Good" ? "This is sitting where it should for what is happening now." : "Etí has nothing to say about this one right now."),
    matters: "Etí only says Too loud or Too quiet when it has measured it. When it cannot tell, it says so and does not guess.",
    where: null,
    careful: "If something sounds wrong to you, trust your ears and make a small change.",
    notes: [],
    active: false,
  };
}

/**
 * One entry of the knowledge bank, read for its own sake on the Learn tab rather than because it is
 * happening right now. There is no live card or fix instance behind it, so there is nothing to show
 * in "Where" and no "back to the card" link.
 */
export function learnFromProblem(problem: Problem): LearnTopic {
  return {
    stateWord: problem.measurable ? "Learn" : "Not measured yet",
    title: problem.name,
    means: problem.words.means,
    matters: problem.words.matters,
    where: null,
    careful: problem.words.careful,
    notes: [],
    active: false,
  };
}

/**
 * A problem that is happening but that nothing on this mixer can fix. There is no card for it, so
 * this is where the volunteer reads that, in the bank's own words for what the sound is.
 */
export function learnFromNoKnob(item: NoKnob): LearnTopic {
  const words = getProblem(item.problemId)?.words;
  return {
    stateWord: "No knob for this",
    title: item.title,
    means: words?.means ?? item.title,
    matters: `${item.note}. ${words?.matters ?? ""}`.trim(),
    where: null,
    careful: "If it bothers people, ask whoever set up the sound system for a graphic EQ on the speakers.",
    notes: [],
    active: false,
  };
}
