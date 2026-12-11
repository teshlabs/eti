import { describe, expect, it } from "vitest";
import { canonicalRole, roleMatches } from "./roles";
import { checkFix, resolveChannel, ungated, type MixContext } from "./sentence";
import { getProfile } from "@eti/mixers";

describe("roles", () => {
  it("reads old role names as the roles that replaced them", () => {
    expect(canonicalRole("pastor")).toBe("main-voice");
    expect(canonicalRole("lead")).toBe("main-voice");
    expect(canonicalRole("piano")).toBe("keys");
    expect(canonicalRole("snare")).toBe("snare");
  });
  it("lets any drum input answer for the kit, and any guitar for the guitar", () => {
    expect(roleMatches("snare", "kit")).toBe(true);
    expect(roleMatches("overheads", "kit")).toBe(true);
    expect(roleMatches("acoustic-guitar", "guitar")).toBe(true);
    expect(roleMatches("cello", "violin")).toBe(true);
    expect(roleMatches("kick", "guitar")).toBe(false);
  });
  it("finds the channel for an old saved map", () => {
    const ctx: MixContext = { profile: getProfile("behringer-xr18")!, channels: [{ n: 1, role: "pastor", name: "Pastor mic" }, { n: 2, role: "piano", name: "Piano" }], gear: { geq: true, subAux: true, comp: false }, moment: "speaking" };
    expect(resolveChannel("main-voice", ctx)?.n).toBe(1);
    expect(resolveChannel("keys", ctx)?.n).toBe(2);
    expect(resolveChannel("likely_mic", ctx)?.n).toBe(1);
  });
});

describe("what the church calls the main speakers", () => {
  it("names the church's own word beside the board's name", async () => {
    const { PROBLEMS } = await import("./bank");
    const { buildAdvice } = await import("./sentence");
    const problem = PROBLEMS.find((p) => p.id === "too-loud-for-moment")!;
    const fix = Object.values(problem.fixes).flat().find((f) => f.control === "main.fader")!;
    const base: MixContext = { profile: getProfile("behringer-xr18")!, channels: [], gear: { geq: true, subAux: true, comp: false }, moment: "worship" };
    const plain = buildAdvice(problem, Object.keys(problem.fixes)[0]!, fix, base).instruction;
    const house = buildAdvice(problem, Object.keys(problem.fixes)[0]!, fix, { ...base, mainWord: "House" }).instruction;
    expect(house).toBe("Reduce house a little.");
    expect(plain).toBe("Reduce the main speakers a little.");
  });
});

describe("naming a channel only while its input is heard", () => {
  const channels = [
    { n: 1, role: "main-voice", name: "Lead vocal" },
    { n: 2, role: "keys", name: "Keyboard" },
    { n: 3, role: "bass", name: "Bass" },
  ];
  const ctx = (over: Partial<MixContext> = {}): MixContext => ({ profile: getProfile("behringer-xr18")!, channels, gear: { geq: true, subAux: true, comp: false }, moment: "worship", ...over });

  it("resolves a named instrument only if its group is heard", () => {
    expect(resolveChannel("keys", ctx({ heard: ["keys"] }))?.n).toBe(2);
    expect(resolveChannel("keys", ctx({ heard: ["bass"] }))).toBeNull();
    expect(resolveChannel("keys", ctx({ heard: [] }))).toBeNull();
    // With no recogniser running nothing is held back.
    expect(resolveChannel("keys", ctx())?.n).toBe(2);
  });

  it("resolves the dominant instrument to one that is heard, never to a silent one", () => {
    expect(resolveChannel("dominant_instrument", ctx({ dominantRole: "keys", heard: ["keys", "bass"] }))?.n).toBe(2);
    // The loudest named is silent now: fall to a heard one, not the first the church has.
    expect(resolveChannel("dominant_instrument", ctx({ dominantRole: "keys", heard: ["bass"] }))?.n).toBe(3);
    expect(resolveChannel("dominant_instrument", ctx({ heard: ["main-voice"] }))).toBeNull();
  });

  it("resolves the likely mic only while speech or singing is heard", () => {
    expect(resolveChannel("likely_mic", ctx({ voiceHeard: true }))?.n).toBe(1);
    expect(resolveChannel("likely_mic", ctx({ voiceHeard: false }))).toBeNull();
    expect(resolveChannel("likely_mic", ungated(ctx({ voiceHeard: false })))?.n).toBe(1);
  });

  it("makes the fix unavailable, and says it is the silence and not a missing input", () => {
    const fix = { control: "channel.compressor", channel_of: "keys", action: "turn_on" } as const;
    const heard = checkFix(fix, ctx({ heard: ["keys"] }));
    expect(heard.available).toBe(true);
    const silent = checkFix(fix, ctx({ heard: ["main-voice"] }));
    expect(silent.available).toBe(false);
    expect(silent.reason).toBe("Etí does not hear that input playing right now");
    const missing = checkFix({ ...fix, channel_of: "organ" }, ctx());
    expect(missing.reason).toBe("No channel for this in your setup");
  });
});
