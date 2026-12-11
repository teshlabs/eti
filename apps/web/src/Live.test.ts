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

function show(f: AnalysisFrame): HTMLElement {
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
    },
  });
  flushSync();
  return document.body;
}

describe("the colour rule on the Live screen", () => {
  it("with feedback ringing, orange is on the answer and the Feedback watch line, and on no tile", () => {
    const body = show(frame(ringing));
    expect(body.textContent).toContain("Feedback. Turn down");
    expect(body.querySelector(".answer.act")).not.toBeNull();
    expect(body.querySelector(".line-word.act")).not.toBeNull();
    const tiles = [...body.querySelectorAll(".tile")];
    expect(tiles.length).toBeGreaterThanOrEqual(4);
    for (const t of tiles) {
      for (const el of [t, ...t.querySelectorAll("*")]) expect(el.className, el.outerHTML).not.toMatch(/\b(act|accent)\b/);
    }
  });

  it("steps the tiles and the Ears line back during a ring, and says why", () => {
    const body = show(frame(ringing));
    expect(body.querySelector(".tiles.wait")).not.toBeNull();
    expect(body.querySelector(".line-row.wait")).not.toBeNull();
    expect(body.textContent).toContain("Other readings wait until the ringing stops.");
    const calm = show(frame({ timeSeconds: 40, status: "clear", tones: [] }));
    expect(calm.querySelector(".tiles.wait")).toBeNull();
    expect(calm.textContent).not.toContain("Other readings wait");
  });

  it("never paints a tile word orange in the style sheet, whatever the state", () => {
    const source = readFileSync(join(process.cwd(), "src/Live.svelte"), "utf8");
    const css = source.slice(source.indexOf("<style>"));
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: (m[1] ?? "").trim(), body: m[2] ?? "" }));
    const tileRules = rules.filter((r) => /\.tile/.test(r.selector));
    expect(tileRules.length).toBeGreaterThan(3);
    for (const r of tileRules) expect(r.body, r.selector).not.toMatch(/var\(--accent\)/);
  });
});
