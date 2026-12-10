import { describe, expect, it } from "vitest";
import { PROBLEMS } from "./bank";
import { priorityTier, relevance } from "./relevance";

const p = (id: string) => PROBLEMS.find((x) => x.id === id)!;

describe("relevance to the moment", () => {
  it("puts the voice first while someone is speaking", () => {
    expect(relevance(p("pastor-speech-unclear"), "speaking")).toBeGreaterThan(relevance(p("keys-covering-vocals"), "speaking"));
    expect(relevance(p("harsh-upper-mids"), "speaking")).toBe(relevance(p("pastor-speech-unclear"), "speaking"));
  });
  it("puts the lead voice, then band balance, then tone in worship", () => {
    const [v, b, t] = [relevance(p("lead-vocal-buried"), "worship"), relevance(p("keys-covering-vocals"), "worship"), relevance(p("harsh-upper-mids"), "worship")];
    expect(v).toBeGreaterThan(b);
    expect(b).toBeGreaterThan(t);
  });
  it("puts the choir first in a choir moment", () => {
    expect(relevance(p("choir-unclear"), "choir")).toBeGreaterThan(relevance(p("lead-vocal-buried"), "choir"));
  });
  it("puts the voice, then hiss and hum, in prayer", () => {
    expect(relevance(p("pastor-speech-unclear"), "prayer")).toBeGreaterThan(relevance(p("hiss"), "prayer"));
    expect(relevance(p("hiss"), "prayer")).toBeGreaterThan(relevance(p("keys-covering-vocals"), "prayer"));
  });
  it("is neutral when the moment is unknown", () => {
    expect(relevance(p("hiss"), null)).toBe(1);
  });
  it("ranks feedback, then distortion, then ear safety above everything else", () => {
    expect(priorityTier(p("feedback-active"))).toBeGreaterThan(priorityTier(p("clipping-distortion")));
    expect(priorityTier(p("clipping-distortion"))).toBeGreaterThan(priorityTier(p("ear-exposure-high")));
    expect(priorityTier(p("ear-exposure-high"))).toBeGreaterThan(priorityTier(p("hiss")));
  });
});
