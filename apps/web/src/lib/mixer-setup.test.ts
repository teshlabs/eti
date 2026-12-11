import { describe, expect, it } from "vitest";
import { channelsFromInputs, defaultMixer, mixerLine, profileFor, reconcileChannels, sanitiseMixer, withFamily, withOther } from "./mixer-setup";
import { getProfile } from "@eti/mixers";
import { defaultInputs, withCount, withTypicalBand } from "./setup";

describe("channel labels from inputs", () => {
  it("lists the typical band in catalogue order, numbered from 1", () => {
    const channels = channelsFromInputs(withTypicalBand(defaultInputs()));
    expect(channels.map((c) => c.name)).toEqual(["Main voice", "Backing voice 1", "Backing voice 2", "Kick", "Snare", "Overhead 1", "Overhead 2", "Keyboard or piano", "Bass guitar", "Talking drum"]);
    expect(channels.map((c) => c.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("gives every channel a role the engine can look up", () => {
    const roles = channelsFromInputs(withTypicalBand(defaultInputs())).map((c) => c.role);
    expect(roles).toContain("keys");
    expect(roles).toContain("snare");
    expect(roles[0]).toBe("main-voice");
  });

  it("keeps a renamed channel when counts change, and renumbers the rest", () => {
    const inputs = withTypicalBand(defaultInputs());
    const renamed = channelsFromInputs(inputs).map((c) => (c.role === "keys" ? { ...c, name: "Yamaha keys" } : c));
    const next = reconcileChannels(renamed, withCount(inputs, "backing-voices", 1));
    expect(next.find((c) => c.role === "keys")?.name).toBe("Yamaha keys");
    expect(next.filter((c) => c.role === "backing").map((c) => c.name)).toEqual(["Backing voice"]);
    expect(next.map((c) => c.n)).toEqual(next.map((_, i) => i + 1));
  });

  it("follows the counts for names that were never changed", () => {
    const first = channelsFromInputs(withCount(defaultInputs(), "backing-voices", 1));
    const next = reconcileChannels(first, withCount(defaultInputs(), "backing-voices", 3));
    expect(next.filter((c) => c.role === "backing").map((c) => c.name)).toEqual(["Backing voice 1", "Backing voice 2", "Backing voice 3"]);
  });

  it("reads a channel map saved with the old roles", () => {
    const old = [{ n: 1, role: "pastor", name: "Pastor mic" }, { n: 2, role: "piano", name: "Grand" }];
    const next = reconcileChannels(old, withCount(withCount(defaultInputs(), "keys", 1), "main-voice", 1));
    expect(next.find((c) => c.role === "keys")?.name).toBe("Grand");
  });
});

describe("mixer record", () => {
  it("starts on the XR18 profile with the sub level ticked when the church has a sub", () => {
    const m = defaultMixer(withCount(defaultInputs(), "subwoofers", 1));
    expect(profileFor(m).id).toBe("behringer-xr18");
    expect(m.gear.subAux).toBe(true);
  });

  it("uses the generic profile of the chosen kind when the brand is Not sure", () => {
    expect(profileFor({ brand: "Not sure", model: "", genericKind: "digital" }).id).toBe("generic-digital");
    expect(profileFor({ brand: "Not sure", model: "", genericKind: "analog" }).id).toBe("generic-analog");
  });

  it("repairs a damaged record, reads old roles as the new ones and sets the profile id", () => {
    const fixed = sanitiseMixer({ brand: "Nobody", model: 5, gear: { geq: 1 }, channels: [{ name: "x", role: "lead" }, null] }, defaultInputs());
    expect(fixed.brand).toBe("Behringer");
    expect(fixed.gear).toEqual({ geq: false, subAux: false, comp: false });
    expect(fixed.channels).toEqual([{ n: 1, role: "main-voice", name: "x" }]);
    expect(fixed.profileId).toBe("behringer-xr18");
  });
});

describe("mixer families", () => {
  const inputs = defaultInputs();

  it("settles a row saved before families existed onto a family, once", () => {
    const old = { brand: "Yamaha", model: "MG16XU", genericKind: "analog", profileId: "yamaha-mg", gear: {}, channels: [] };
    const fixed = sanitiseMixer(old, inputs);
    expect(fixed.familyId).toBe("yamaha-mg-large");
    expect(fixed.profileId).toBe("yamaha-mg-large");
    expect(sanitiseMixer(fixed, inputs)).toEqual(fixed);
  });

  it("a saved family that was merged away falls to the first family of its brand", () => {
    const fixed = sanitiseMixer({ brand: "Soundcraft", model: "EFX", genericKind: "analog", profileId: "soundcraft-efx" }, inputs);
    expect(fixed.brand).toBe("Soundcraft");
    expect(getProfile(fixed.profileId)).toBeDefined();
  });

  it("picking a family sets brand, model and ids together and drops any Other answers", () => {
    const other = withOther(defaultMixer(inputs), { kind: "analog", toneKnobs: 4, midSweeps: true, graphicEq: true });
    const picked = withFamily(other, getProfile("yamaha-tf")!);
    expect(picked.other).toBeUndefined();
    expect(picked.profileId).toBe("yamaha-tf");
    expect(picked.genericKind).toBe("digital");
    expect(mixerLine(picked)).toBe("Yamaha TF");
  });

  it("Other survives a save and read, and the profile follows the answers", () => {
    const answers = { kind: "analog", toneKnobs: 2, midSweeps: false, graphicEq: true } as const;
    const record = sanitiseMixer(withOther(defaultMixer(inputs), answers), inputs);
    expect(record.other).toEqual(answers);
    expect(record.profileId).toBe("other-analog-2-0-1");
    expect(profileFor(record).channelEq.bands.map((b) => b.id)).toEqual(["low", "high"]);
    expect(mixerLine(record)).toBe("Other mixer");
  });

  it("a damaged Other answer set is dropped rather than trusted", () => {
    const record = sanitiseMixer({ ...defaultMixer(inputs), other: { kind: "robot" } }, inputs);
    expect(record.other).toBeUndefined();
    expect(record.profileId).toBe("behringer-xr18");
  });
});
