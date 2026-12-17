// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AnalysisFrame } from "@eti/engine";
import Live from "./Live.svelte";
import { defaultInputs } from "./lib/setup";
import { defaultMixer } from "./lib/mixer-setup";

vi.mock("@capacitor/haptics", () => ({
  Haptics: { impact: vi.fn(() => Promise.resolve()) },
  ImpactStyle: { Light: "LIGHT", Medium: "MEDIUM" },
}));
import { Haptics } from "@capacitor/haptics";

const calmFrame: AnalysisFrame = {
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
  feedback: { timeSeconds: 40, status: "clear", tones: [] },
} as unknown as AnalysisFrame;

// happy-dom cancels a leaving sheet's animation when the test unmounts it, which rejects; a no-op animation avoids that noise.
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
  vi.clearAllMocks();
});

function show(overrides: Record<string, unknown> = {}): HTMLElement {
  if (mounted) void unmount(mounted);
  document.body.innerHTML = "";
  const inputs = defaultInputs();
  mounted = mount(Live, {
    target: document.body,
    props: {
      frame: calmFrame,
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
      ...overrides,
    },
  });
  flushSync();
  return document.body;
}

describe("the moment chip opens one sheet with both choices", () => {
  it("is closed to start with, and has no visible End service button", () => {
    const body = show();
    expect(body.querySelector("[role=\"dialog\"]")).toBeNull();
    expect(body.textContent).not.toContain("End service");
  });

  it("opens on tap, offers the moments and End service, and End service calls onStop", () => {
    const onStop = vi.fn();
    const body = show({ onStop });
    const chip = body.querySelector<HTMLButtonElement>(".momentchip")!;
    chip.click();
    flushSync();
    // The sheet is now the shared bottom Sheet (a dialog), replacing the old inline card.
    const sheet = body.querySelector("[role=\"dialog\"]");
    expect(sheet).not.toBeNull();
    expect(sheet!.textContent).toContain("End service");

    const end = [...sheet!.querySelectorAll("button")].find((b) => b.textContent?.trim() === "End service")!;
    end.click();
    flushSync();
    expect(onStop).toHaveBeenCalledTimes(1);
  });
});

describe("a notice banner sits above the card only when there is something to say", () => {
  it("is absent when everything is fine", () => {
    const body = show();
    expect(body.querySelector(".notice")).toBeNull();
  });

  it("appears, with a title and body, when the mic permission is denied", () => {
    const body = show({ micPermission: "denied" });
    const notice = body.querySelector(".notice");
    expect(notice).not.toBeNull();
    expect(notice!.querySelector(".notice-title")).not.toBeNull();
  });
});

describe("haptics", () => {
  const ringing: AnalysisFrame["feedback"] = {
    timeSeconds: 40,
    status: "ringing",
    tones: [{ frequency: 2500, growthDbPerSecond: 12, levelDb: -20 }],
  } as unknown as AnalysisFrame["feedback"];

  it("gives a light tap when the volunteer says they did it", () => {
    const body = show({ frame: { ...calmFrame, feedback: ringing } });
    // During feedback the button names the action that was asked for.
    const did = [...body.querySelectorAll("button")].find((b) => b.textContent?.includes("I turned it down"));
    expect(did).toBeTruthy();
    did!.click();
    flushSync();
    expect(Haptics.impact).toHaveBeenCalledWith({ style: "LIGHT" });
  });

  it("gives one medium tap when feedback first takes over the screen", () => {
    show({ frame: { ...calmFrame, feedback: ringing } });
    const calls = (Haptics.impact as ReturnType<typeof vi.fn>).mock.calls.filter((c) => c[0]?.style === "MEDIUM");
    expect(calls.length).toBe(1);
  });
});

describe("evidence is one tap away", () => {
  it("opens the numbers behind the answer in a sheet, without turning Show numbers on", () => {
    const body = show();
    expect(body.querySelector('[aria-label="Numbers"]')).toBeNull();
    const why = [...body.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Why Etí says this")!;
    why.click();
    flushSync();
    const sheet = body.querySelector('[role="dialog"][aria-label="Why Etí says this"]');
    expect(sheet).not.toBeNull();
    expect(sheet!.querySelector('[aria-label="Numbers"]')).not.toBeNull();
  });
});
