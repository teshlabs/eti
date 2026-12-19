// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AnalysisFrame } from "@eti/engine";
import Live from "./Live.svelte";
import { defaultInputs } from "./lib/setup";
import { defaultMixer } from "./lib/mixer-setup";

const frame = (feedback: AnalysisFrame["feedback"]): AnalysisFrame =>
  ({
    timeSeconds: 40,
    guard: { confidence: 0.9, issues: [], levelDbfs: -30 },
    loudness: { momentaryLufs: -20, shortTermLufs: -21 },
    level: { zSlowDbfs: -20, aSlowDbfs: -20, cSlowDbfs: -18 },
    leqFramesDbfs: [],
    speechBands: { centres: [], levelsDb: [] },
    leqA: { leq1: -21, leq10: -22, leq60: -23, coveredSeconds: 60 },
    bands: { centres: [], levelsDb: [] },
    lowEnd: { subDb: -40, sustainedDb: -45, peakDb: -35, punchDb: 8, kickCount: 0, coveredSeconds: 3 },
    sibilance: { sibilanceDb: -50, voiceDb: -40, ratioDb: -10 },
    feedback,
  }) as AnalysisFrame;

const ringing: AnalysisFrame["feedback"] = { timeSeconds: 40, status: "ringing", tones: [{ frequency: 2500, growthDbPerSecond: 12, levelDb: -20 }] } as unknown as AnalysisFrame["feedback"];

// happy-dom's animations reject when a sheet closes mid-rise; a still stand-in keeps the test about the screen.
beforeAll(() => {
  Element.prototype.animate = function () {
    return { cancel() {}, finish() {}, pause() {}, play() {}, reverse() {}, finished: Promise.resolve(), onfinish: null, currentTime: 0 } as unknown as Animation;
  };
});

let mounted: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (mounted) void unmount(mounted);
  mounted = null;
  document.body.innerHTML = "";
});

function show(f: AnalysisFrame, over: Record<string, unknown> = {}): HTMLElement {
  if (mounted) void unmount(mounted);
  document.body.innerHTML = "";
  const inputs = defaultInputs();
  mounted = mount(Live, {
    target: document.body,
    props: {
      frame: f,
      offsetDb: 100,
      setup: inputs,
      setupName: "My church",
      showNumbers: false,
      onShowNumbers: () => {},
      venue: "church",
      mainWord: "Main",
      mixer: defaultMixer(inputs),
      room: null,
      moment: null,
      instruments: null,
      recognition: "off",
      log: null,
      startDose: 0,
      restartCount: 0,
      watchdogState: "running",
      environment: { online: true, battery: null, charging: null, wakeLock: "held", visible: true, thermal: null } as never,
      micPermission: "granted",
      onNoticeAction: () => {},
      onPickMoment: () => {},
      onAutoMoment: () => {},
      onStop: () => {},
      onCalibrate: () => {},
      ...over,
    },
  });
  flushSync();
  return document.body;
}

describe("an uncalibrated phone", () => {
  // Round 4 bug: "Calibrate to see it" on the How loud tile and "Calibrate the phone to see this" on the
  // loudness line said the same thing twice on every Live screen. It is said once, as the way to calibrate.
  it("says to calibrate once, as a button that starts calibration, not as filler on every reading", () => {
    let asked = 0;
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }), {
      offsetDb: null,
      onCalibrate: () => (asked += 1),
      preview: { decision: { status: "quiet", headline: "", note: "", cards: [], noKnob: [], log: [] }, programPresent: true },
    });
    expect(body.textContent!.match(/[Cc]alibrat/g)).toHaveLength(1);
    const button = [...body.querySelectorAll("button")].find((b) => /calibrat/i.test(b.textContent ?? ""));
    expect(button).toBeDefined();
    button!.click();
    expect(asked).toBe(1);
  });

  it("once calibrated, says nothing about calibrating", () => {
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }), {
      preview: { decision: { status: "quiet", headline: "", note: "", cards: [], noKnob: [], log: [] }, programPresent: true },
    });
    expect(body.textContent).not.toMatch(/[Cc]alibrat/);
  });
});

describe("the microphone is off", () => {
  // Round 4 bug: with the microphone permission refused, the head still said Listening beside the
  // banner that says Etí cannot hear the room.
  it("does not say Listening in the head", () => {
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }), { micPermission: "denied" });
    const head = body.querySelector("header")!;
    expect(head.textContent).not.toMatch(/Listening/);
    expect(head.textContent).toMatch(/Mic off/);
  });

  // Bug: "Waiting for the music." sat under "Can't hear the room", two answers at once.
  it("lets the notice stand alone, with no verdict under it", () => {
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }), { micPermission: "denied" });
    expect(body.textContent).toContain("Can't hear the room");
    expect(body.querySelector(".answer")).toBeNull();
    expect(body.textContent).not.toContain("Waiting for the music.");
  });
});

describe("the colour rule on the Live screen", () => {
  it("with feedback ringing, the danger takes the screen: the answer and its ringing tone, and no tiles at all", () => {
    const body = show(frame(ringing));
    expect(body.querySelector(".answer .alarm-word")?.textContent).toContain("Feedback");
    expect(body.querySelector(".answer .ringhz")).not.toBeNull();
    expect(body.querySelector(".answer-text")?.textContent).toMatch(/^Turn down/);
    expect(body.querySelector(".live.alarm")).not.toBeNull();
    expect(body.querySelector(".answer.act")).not.toBeNull();
    expect(body.querySelectorAll(".tile")).toHaveLength(0);
    expect(body.textContent).not.toContain("What Etí hears");
  });

  // Daniel saw the word Feedback twice in a row and the ringing tone three times on one red screen.
  it("says Feedback once and the ringing tone in the readout, not again in a watch line", () => {
    const body = show(frame(ringing));
    expect(body.textContent!.match(/Feedback/g)).toHaveLength(1);
    expect(body.querySelector(".lines")).toBeNull();
    expect(body.textContent).not.toContain("Feedback watch");
  });

  it("says once, inside the answer, that everything else waits for the ringing", () => {
    const body = show(frame(ringing));
    expect(body.querySelector(".answer .wait-note")?.textContent).toBe("Other readings wait until the ringing stops.");
    const calm = show(frame({ timeSeconds: 40, status: "clear", tones: [] }));
    expect(calm.querySelector(".live.alarm")).toBeNull();
    expect(calm.textContent).not.toContain("Other readings wait");
  });

  it("uses plain words: no Ears line, and loudness over time is said as a share of the day's limit", () => {
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }));
    expect(body.textContent).not.toMatch(/\bEars\b/);
    expect(body.textContent).toContain("of today's limit");
  });

  it("while nothing is playing, shows no empty tiles; what Etí hears is one calm line", () => {
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }));
    expect(body.querySelectorAll(".tile")).toHaveLength(0);
    expect(body.querySelector(".hearing")).not.toBeNull();
  });

  it("says Try not to knock the phone once, not as a notice and again as the answer", () => {
    const f = frame({ timeSeconds: 40, status: "clear", tones: [] });
    const body = show({ ...f, guard: { ...f.guard, issues: ["handling"] } });
    expect(body.textContent).toContain("Try not to knock the phone.");
    expect(body.querySelector(".notice")).toBeNull();
    expect(body.textContent!.match(/Hold/g)).toHaveLength(1);
  });

  it("never paints a tile word orange in the style sheet, whatever the state", () => {
    const source = readFileSync(join(process.cwd(), "src/Live.svelte"), "utf8");
    const css = source.slice(source.indexOf("<style>"));
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: (m[1] ?? "").trim(), body: m[2] ?? "" }));
    const tileRules = rules.filter((r) => /\.tile/.test(r.selector));
    expect(tileRules.length).toBeGreaterThanOrEqual(3);
    for (const r of tileRules) expect(r.body, r.selector).not.toMatch(/var\(--accent\)/);
  });
});

describe("That's wrong", () => {
  // Handoff item 7: every suggestion has a way to say it is wrong, and the reason is kept for learning.
  it("is offered under a suggestion, asks why, and hands the reason on with Etí's own words", async () => {
    const kept: Array<{ problemId: string; reason: string; advice: string }> = [];
    const card = {
      problemId: "keys-covering-vocals",
      title: "The keyboard is covering the voice",
      advice: { problemId: "keys-covering-vocals", causeId: "c", fix: { control: "channel.fader", action: "down" }, amountDb: 3, limited: false, channel: { n: 7, role: "keys", name: "Keyboard" }, symptom: "", instruction: "Bring the keyboard down a little.", where: "Channel 7, Keyboard: the fader.", numbers: "-3 dB on the fader", reason: "It is covering the voice.", sentence: "", notes: [], steps: [] },
      severity: 2, confidence: 0.8, fixability: 1, score: 1, state: "todo", before: null, after: null, undo: null, doneAt: null, windowSeconds: null,
    };
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }), {
      onWrong: (e: { problemId: string; reason: string; advice: string }) => kept.push(e),
      preview: { decision: { status: "advice", headline: "", note: "", cards: [card], noKnob: [], log: [] }, programPresent: true },
    });
    const wrong = [...body.querySelectorAll("button")].find((b) => b.textContent?.trim() === "That's wrong");
    expect(wrong).toBeDefined();
    wrong!.click();
    flushSync();
    await new Promise((r) => setTimeout(r, 0));
    flushSync();
    const reason = [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "I don't hear that");
    expect(reason).toBeDefined();
    reason!.click();
    flushSync();
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ problemId: "keys-covering-vocals", reason: "not-heard", advice: "Bring the keyboard down a little." });
  });
});

describe("Show numbers on a fix", () => {
  // Bug: with Show numbers on, the cue card printed "-3 dB" beside the fader and again as "Amount -3 dB
  // on the fader" under it.
  it("prints the amount once, beside the move", () => {
    const card = {
      problemId: "keys-covering-vocals",
      title: "The keyboard is covering the voice",
      advice: { problemId: "keys-covering-vocals", causeId: "c", fix: { control: "channel.fader", action: "down" }, amountDb: 3, limited: false, channel: { n: 7, role: "keys", name: "Keyboard" }, symptom: "", instruction: "Bring the keyboard down a little.", where: "Channel 7, Keyboard: the fader.", numbers: "-3 dB on the fader", reason: "It is covering the voice.", sentence: "", notes: [], steps: [] },
      severity: 2, confidence: 0.8, fixability: 1, score: 1, state: "todo", before: null, after: null, undo: null, doneAt: null, windowSeconds: null,
    };
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }), {
      showNumbers: true,
      preview: { decision: { status: "advice", headline: "", note: "", cards: [card], noKnob: [], log: [] }, programPresent: true },
    });
    const answer = body.querySelector(".answer");
    expect(answer?.textContent).toContain("-3 dB");
    expect(answer?.textContent).not.toContain("-3 dB on the fader");
    expect(answer?.textContent?.match(/-3 dB/g)).toHaveLength(1);
  });

  // Bug: moving the channel's name onto the control's line printed "Keyboard.The fader" with no space.
  it("keeps a space between the channel's name and the control", () => {
    const card = {
      problemId: "keys-covering-vocals",
      title: "The keyboard is covering the voice",
      advice: { problemId: "keys-covering-vocals", causeId: "c", fix: { control: "channel.fader", action: "down" }, amountDb: 3, limited: false, channel: { n: 7, role: "keys", name: "Keyboard" }, symptom: "", instruction: "Bring the keyboard down a little.", where: "Channel 7, Keyboard: the fader.", numbers: "-3 dB on the fader", reason: "It is covering the voice.", sentence: "", notes: [], steps: [] },
      severity: 2, confidence: 0.8, fixability: 1, score: 1, state: "todo", before: null, after: null, undo: null, doneAt: null, windowSeconds: null,
    };
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }), {
      preview: { decision: { status: "advice", headline: "", note: "", cards: [card], noKnob: [], log: [] }, programPresent: true },
    });
    const where = body.querySelector(".move-words .where")?.textContent ?? "";
    expect(where).toMatch(/^Keyboard\. \S/);
  });
});

describe("setup from the Live screen", () => {
  const setupButton = (body: HTMLElement) => body.querySelector<HTMLButtonElement>('.head [aria-label="Setup: change it or start over"]');

  it("keeps setup one tap away in the top corner once it is off the tab bar", () => {
    const onEditSetup = vi.fn();
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }), { onEditSetup });
    setupButton(body)!.click();
    expect(onEditSetup).toHaveBeenCalledOnce();
  });

  it("leaves the corner to the alarm while feedback rings", () => {
    const body = show(frame(ringing), { onEditSetup: () => {} });
    expect(setupButton(body)).toBeNull();
  });
});
