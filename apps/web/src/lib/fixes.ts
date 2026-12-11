import type { Card, DecisionState } from "@eti/engine";

/**
 * What each Fix now card shows. One card is the one to act on; the rest wait, dimmed, until it is
 * done. After "I did it" the card says Etí is listening, then Helped, No change or Worse.
 */

export interface FixView {
  id: string;
  mark: string;
  title: string;
  how: string;
  /** Where the control is on this family's board or app. */
  where: string;
  /** The engineer's line, for the Show numbers switch. Null when there is no number to give. */
  numbers: string | null;
  /** "active" is the one to act on, "waiting" is next in line, "result" is a finished fix. */
  kind: "active" | "waiting" | "result";
  status: string | null;
  tone: "normal" | "good" | "bad";
  /** Worse offers the move back. */
  canUndo: boolean;
  card: Card;
}

const RESULT_TEXT: Record<Card["state"], { status: string | null; tone: FixView["tone"] }> = {
  todo: { status: null, tone: "normal" },
  checking: { status: "Listening to check…", tone: "normal" },
  helped: { status: "Helped. Nice.", tone: "good" },
  "no-change": { status: "No change. Etí will try another way.", tone: "normal" },
  worse: { status: "Worse. Put it back.", tone: "bad" },
  undone: { status: "Put back.", tone: "normal" },
  unclear: { status: "Couldn't tell. The music changed while Etí was listening.", tone: "normal" },
};

export function fixViews(state: DecisionState): FixView[] {
  let firstTodoSeen = false;
  return state.cards.map((card, i) => {
    const text = RESULT_TEXT[card.state];
    const isTodo = card.state === "todo";
    const active = isTodo && !firstTodoSeen;
    if (isTodo) firstTodoSeen = true;
    const kind: FixView["kind"] = isTodo ? (active ? "active" : "waiting") : "result";
    return {
      id: `${card.problemId}:${i}`,
      mark: String(i + 1),
      title: card.advice.instruction,
      how: card.advice.reason,
      where: card.advice.where,
      numbers: card.advice.numbers,
      kind,
      status: text.status,
      tone: text.tone,
      canUndo: card.state === "worse" && card.undo !== null,
      card,
    };
  });
}

/** The one line above the cards when there is nothing to do. */
export function fixHeadline(state: DecisionState): string | null {
  if (state.cards.length > 0 && state.status !== "unsure") return null;
  return state.status === "unsure" ? state.note || state.headline : state.note;
}
