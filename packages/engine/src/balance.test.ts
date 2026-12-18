import { describe, expect, it } from "vitest";
import { createBalanceTracker, emptyTemplates, teachTemplates } from "./balance";
import type { BalanceGroup } from "./targets";

const CENTRES = Array.from({ length: 25 }, (_, i) => 50 * Math.pow(2, i / 3));
const bump = (hz: number, c: number, w: number): number => Math.exp(-0.5 * Math.pow(Math.log2(hz / c) / w, 2));
const SHAPE: Record<string, (hz: number) => number> = {
  "main-voice": (hz) => bump(hz, 300, 0.7) + 0.9 * bump(hz, 2500, 0.8),
  keys: (hz) => 0.8 * bump(hz, 400, 1.2) + 0.5 * bump(hz, 1500, 1.0),
  guitar: (hz) => 0.9 * bump(hz, 700, 0.8) + 0.7 * bump(hz, 3000, 0.7),
  kit: (hz) => bump(hz, 60, 0.35) + 0.4 * bump(hz, 5000, 0.9),
};
const HISS = CENTRES.map(() => 1e-6);

function shapePower(name: string, gainDb: number): number[] {
  const raw = CENTRES.map((hz) => SHAPE[name]!(hz));
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((r) => (r / sum) * Math.pow(10, gainDb / 10));
}
function frameDb(gains: Record<string, number>, seed: number): number[] {
  return CENTRES.map((_, k) => {
    let p = HISS[k] as number;
    for (const [n, g] of Object.entries(gains)) p += shapePower(n, g)[k] as number;
    // Small deterministic flutter so the frames are not identical.
    return 10 * Math.log10(p) + 0.4 * Math.sin(seed * 1.7 + k * 2.3);
  });
}
const frames = (gains: Record<string, number>, n: number): number[][] => Array.from({ length: n }, (_, i) => frameDb(gains, i));

function taught() {
  const silence = frames({}, 30);
  return teachTemplates(
    silence,
    (["main-voice", "keys", "guitar", "kit"] as BalanceGroup[]).map((group) => ({ group, frames: frames({ [group]: -20 }, 80) })),
    1,
  );
}

function run(gains: Record<string, number>, moment: "worship" | "praise" = "worship") {
  const tracker = createBalanceTracker(taught());
  let reading = null as ReturnType<typeof tracker.update>;
  for (let i = 0; i < 120; i++) reading = tracker.update(i * 0.1, frameDb(gains, i), moment, null);
  return reading;
}

describe("balance tracker", () => {
  it("says nothing without taught templates", () => {
    const tracker = createBalanceTracker(emptyTemplates());
    let r = null as ReturnType<typeof tracker.update>;
    for (let i = 0; i < 100; i++) r = tracker.update(i * 0.1, frameDb({ "main-voice": -20 }, i), "worship", null);
    expect(r).toBeNull();
  });

  it("reads a balanced band as inside the range", () => {
    const r = run({ "main-voice": -20, keys: -27, guitar: -28, kit: -27 });
    expect(r?.trusted).toBe(true);
    expect(r?.dominant).toBeNull();
    expect(Math.abs((r?.relativeDb.keys ?? 0) + 7)).toBeLessThan(2);
  });

  it("names the keys when they cover the voice", () => {
    const r = run({ "main-voice": -20, keys: -17, guitar: -28, kit: -27 });
    expect(r?.dominant?.group).toBe("keys");
    expect(r?.offDb.keys).toBeGreaterThan(2);
  });

  it("reads a lost guitar as negative", () => {
    const r = run({ "main-voice": -20, keys: -27, guitar: -36, kit: -27 });
    expect(r?.offDb.guitar).toBeLessThan(-3);
  });

  it("uses the choir as the reference in a choir moment only when taught", () => {
    const tracker = createBalanceTracker(taught());
    let r = null as ReturnType<typeof tracker.update>;
    for (let i = 0; i < 120; i++) r = tracker.update(i * 0.1, frameDb({ "main-voice": -20 }, i), "choir", null);
    expect(r).toBeNull();
  });

  it("refines a template from a volunteer move", () => {
    const tracker = createBalanceTracker(taught());
    for (let i = 0; i < 60; i++) tracker.update(i * 0.1, frameDb({ "main-voice": -20, keys: -20 }, i), "worship", null);
    const before = tracker.recentPower()!;
    for (let i = 60; i < 120; i++) tracker.update(i * 0.1, frameDb({ "main-voice": -20, keys: -26 }, i), "worship", null);
    const after = tracker.recentPower()!;
    expect(tracker.learnFromMove("keys", -6, before, after)).toBe(true);
    expect(tracker.templates().inputs.find((i) => i.group === "keys")?.refinedBy).toBe(1);
    expect(tracker.learnFromMove("horns", -6, before, after)).toBe(false);
  });
});

describe("balance tracker, frame by frame", () => {
  const groups = ["main-voice", "keys", "guitar", "kit"] as BalanceGroup[];
  function taughtWithShapes() {
    return teachTemplates(
      frames({}, 30),
      groups.map((group) => ({ group, frames: frames({ [group]: -20 }, 80) })),
      1,
      { silenceFrames: frames({}, 30), taught: groups.map((group) => ({ group, frames: frames({ [group]: -20 }, 80) })) },
    );
  }
  function runFrames(gains: Record<string, number>) {
    const tracker = createBalanceTracker(taughtWithShapes(), { method: "frames" });
    expect(tracker.method()).toBe("frames");
    let reading = null as ReturnType<typeof tracker.update>;
    // The same levels serve as slow and fast here; the frame fit reads only the fast ones.
    for (let i = 0; i < 120; i++) reading = tracker.update(i * 0.1, frameDb(gains, i), "worship", null, frameDb(gains, i));
    return reading;
  }

  it("teaches shapes for every input and the room only when fast frames are given", () => {
    const t = taughtWithShapes();
    expect(t.backgroundShapes?.length).toBeGreaterThan(0);
    expect(t.inputs.every((i) => (i.shapes?.length ?? 0) > 0)).toBe(true);
    expect(taught().inputs.some((i) => i.shapes !== undefined)).toBe(false);
  });

  it("reads each part against the voice within 1.5 dB", () => {
    const want = { "main-voice": -20, keys: -27, guitar: -31, kit: -24 };
    const r = runFrames(want);
    expect(r?.trusted).toBe(true);
    for (const g of ["keys", "guitar", "kit"] as const) expect(Math.abs((r?.relativeDb[g] as number) - (want[g] + 20))).toBeLessThan(1.5);
  });

  it("names the keys when they cover the voice", () => {
    const r = runFrames({ "main-voice": -20, keys: -17, guitar: -28, kit: -27 });
    expect(r?.dominant?.group).toBe("keys");
  });

  it("keeps the old way when the switch is off, the templates lack shapes, or no fast levels come", () => {
    expect(createBalanceTracker(taughtWithShapes()).method()).toBe("templates");
    expect(createBalanceTracker(taught(), { method: "frames" }).method()).toBe("templates");
    const tracker = createBalanceTracker(taughtWithShapes(), { method: "frames" });
    const old = createBalanceTracker(taughtWithShapes());
    let a = null as ReturnType<typeof tracker.update>;
    let b = null as ReturnType<typeof old.update>;
    for (let i = 0; i < 120; i++) {
      a = tracker.update(i * 0.1, frameDb({ "main-voice": -20, keys: -25 }, i), "worship", null);
      b = old.update(i * 0.1, frameDb({ "main-voice": -20, keys: -25 }, i), "worship", null);
    }
    expect(a).toEqual(b);
  });
});
