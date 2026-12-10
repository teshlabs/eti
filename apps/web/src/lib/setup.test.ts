import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { openDb } from "./db";
import { channelsFromSetup, defaultMixer, profileFor, reconcileChannels, sanitiseMixer } from "./mixer-setup";
import { loadSetting, saveSetting } from "./settings";
import { MAX_COUNT, SETUP_KEY, defaultSetup, sanitiseSetup, setupSummary, setupTotals, withCount, withExtra } from "./setup";

describe("setup counts", () => {
  it("starts with a typical Lagos band: 11 inputs and 5 speakers", () => {
    const totals = setupTotals(defaultSetup());
    expect(totals).toEqual({ inputs: 11, speakers: 5 });
  });

  it("changes a count, never below zero or above the limit", () => {
    let s = withCount(defaultSetup(), "backing", 6);
    expect(s.counts["backing"]).toBe(6);
    expect(setupTotals(s).inputs).toBe(13);
    s = withCount(s, "backing", -4);
    expect(s.counts["backing"]).toBe(0);
    s = withCount(s, "backing", 999);
    expect(s.counts["backing"]).toBe(MAX_COUNT);
  });

  it("keeps speakers out of the input total", () => {
    const s = withCount(defaultSetup(), "subs", 3);
    expect(setupTotals(s)).toEqual({ inputs: 11, speakers: 7 });
  });

  it("adds something else as an input, and a repeat adds one more", () => {
    let s = withExtra(defaultSetup(), "  Flute ");
    expect(setupTotals(s).inputs).toBe(12);
    s = withExtra(s, "flute");
    expect(s.extras).toHaveLength(1);
    expect(setupTotals(s).inputs).toBe(13);
    expect(withExtra(s, "   ")).toBe(s);
    s = withCount(s, s.extras[0]!.id, 0);
    expect(setupTotals(s).inputs).toBe(11);
  });

  it("describes the church in a line", () => {
    expect(setupSummary(defaultSetup())).toBe("11 inputs · 2 tops, 1 sub");
    expect(setupSummary(withCount(withCount(withCount(defaultSetup(), "tops", 1), "subs", 0), "keys", 0))).toBe("10 inputs · 1 top");
  });

  it("repairs a damaged saved value", () => {
    expect(sanitiseSetup("nonsense").counts["pastor"]).toBe(1);
    const s = sanitiseSetup({ counts: { pastor: "x", lead: 300, unknown: 5 }, extras: [{ id: 1 }] });
    expect(s.counts["pastor"]).toBe(1);
    expect(s.counts["lead"]).toBe(MAX_COUNT);
    expect(s.counts["unknown"]).toBeUndefined();
    expect(s.extras).toEqual([]);
  });
});

describe("channel labels from setup", () => {
  it("lists the default band the way the approved design does", () => {
    const names = channelsFromSetup(defaultSetup()).map((c) => c.name);
    expect(names).toEqual([
      "Pastor mic", "Lead vocal", "Backing vocal 1", "Backing vocal 2", "Backing vocal 3", "Backing vocal 4",
      "Keyboard", "Talking drum", "Drum kit", "Bass guitar", "Guitar",
    ]);
    expect(channelsFromSetup(defaultSetup()).map((c) => c.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it("gives every channel a role the engine can look up", () => {
    const roles = channelsFromSetup(defaultSetup()).map((c) => c.role);
    expect(roles.slice(0, 3)).toEqual(["pastor", "lead", "backing"]);
    expect(roles).toContain("keys");
  });

  it("keeps a renamed channel when counts change, and renumbers the rest", () => {
    const first = channelsFromSetup(defaultSetup());
    const renamed = first.map((c) => (c.role === "keys" ? { ...c, name: "Yamaha keys" } : c));
    const setup = withCount(defaultSetup(), "backing", 2);
    const next = reconcileChannels(renamed, setup);
    expect(next.find((c) => c.role === "keys")?.name).toBe("Yamaha keys");
    expect(next.filter((c) => c.role === "backing").map((c) => c.name)).toEqual(["Backing vocal 1", "Backing vocal 2"]);
    expect(next.map((c) => c.n)).toEqual(next.map((_, i) => i + 1));
  });

  it("follows the counts for names that were never changed", () => {
    const first = channelsFromSetup(withCount(defaultSetup(), "backing", 1));
    expect(first.find((c) => c.role === "backing")?.name).toBe("Backing vocal");
    const next = reconcileChannels(first, withCount(defaultSetup(), "backing", 3));
    expect(next.filter((c) => c.role === "backing").map((c) => c.name)).toEqual(["Backing vocal 1", "Backing vocal 2", "Backing vocal 3"]);
  });
});

describe("mixer record", () => {
  it("starts on the XR18 profile with the sub level ticked because the church has a sub", () => {
    const m = defaultMixer(defaultSetup());
    expect(profileFor(m).id).toBe("behringer-xr18");
    expect(m.gear.subAux).toBe(true);
    expect(m.channels).toHaveLength(11);
  });

  it("uses the generic profile of the chosen kind when the brand is Not sure", () => {
    expect(profileFor({ brand: "Not sure", model: "", genericKind: "digital" }).id).toBe("generic-digital");
    expect(profileFor({ brand: "Not sure", model: "", genericKind: "analog" }).id).toBe("generic-analog");
  });

  it("repairs a damaged record and sets the profile id", () => {
    const fixed = sanitiseMixer({ brand: "Nobody", model: 5, gear: { geq: 1 }, channels: [{ name: "x", role: "lead" }, null] }, defaultSetup());
    expect(fixed.brand).toBe("Behringer");
    expect(fixed.gear).toEqual({ geq: false, subAux: false, comp: false });
    expect(fixed.channels).toEqual([{ n: 1, role: "lead", name: "x" }]);
    expect(fixed.profileId).toBe("behringer-xr18");
  });
});

describe("saved in IndexedDB", () => {
  it("saves and loads the setup, and survives reopening", async () => {
    const factory = new IDBFactory();
    const db = await openDb(factory);
    expect(await loadSetting(db, SETUP_KEY)).toBeNull();
    await saveSetting(db, SETUP_KEY, withCount(defaultSetup(), "choir", 8));
    db.close();
    const again = await openDb(factory);
    const loaded = sanitiseSetup(await loadSetting(again, SETUP_KEY));
    expect(loaded.counts["choir"]).toBe(8);
    again.close();
  });
});

describe("church name", () => {
  it("starts with a plain default and keeps a typed name", async () => {
    const { sanitiseSetup, defaultSetup, DEFAULT_CHURCH_NAME } = await import("./setup");
    expect(defaultSetup().churchName).toBe(DEFAULT_CHURCH_NAME);
    expect(sanitiseSetup({ ...defaultSetup(), churchName: "  Main   hall " }).churchName).toBe("Main hall");
    expect(sanitiseSetup({ ...defaultSetup(), churchName: "   " }).churchName).toBe(DEFAULT_CHURCH_NAME);
    expect(sanitiseSetup({ counts: {} }).churchName).toBe(DEFAULT_CHURCH_NAME);
  });
});
