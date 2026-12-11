import { describe, expect, it } from "vitest";
import { canonicalRole, roleMatches } from "./roles";
import { resolveChannel, type MixContext } from "./sentence";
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
