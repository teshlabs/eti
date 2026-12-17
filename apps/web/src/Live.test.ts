// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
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
});

describe("the colour rule on the Live screen", () => {
  it("with feedback ringing, the danger takes the screen: the answer and the Feedback watch line, and no tiles at all", () => {
    const body = show(frame(ringing));
    expect(body.textContent).toContain("Feedback. Turn down");
    expect(body.querySelector(".live.alarm")).not.toBeNull();
    expect(body.querySelector(".answer.act")).not.toBeNull();
    expect(body.querySelector(".line-word.act")).not.toBeNull();
    expect(body.querySelectorAll(".tile")).toHaveLength(0);
    expect(body.textContent).not.toContain("What Etí hears");
  });

  it("says once, inside the answer, that everything else waits for the ringing", () => {
    const body = show(frame(ringing));
    expect(body.querySelector(".answer .wait-note")?.textContent).toBe("Other readings wait until the ringing stops.");
    const calm = show(frame({ timeSeconds: 40, status: "clear", tones: [] }));
    expect(calm.querySelector(".live.alarm")).toBeNull();
    expect(calm.textContent).not.toContain("Other readings wait");
  });

  it("uses plain words: no Ears line, and loudness over time is said as what it is", () => {
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }));
    expect(body.textContent).not.toMatch(/\bEars\b/);
    expect(body.textContent).toContain("Loud for how long");
  });

  it("while nothing is playing, shows no empty tiles; what Etí hears is one calm line", () => {
    const body = show(frame({ timeSeconds: 40, status: "clear", tones: [] }));
    expect(body.querySelectorAll(".tile")).toHaveLength(0);
    expect(body.querySelector(".hearing")).not.toBeNull();
  });

  it("says Hold the phone still once, not as a notice and again as the answer", () => {
    const f = frame({ timeSeconds: 40, status: "clear", tones: [] });
    const body = show({ ...f, guard: { ...f.guard, issues: ["handling"] } });
    expect(body.textContent).toContain("Hold the phone still.");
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
