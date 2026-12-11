import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { GROUPS, PROFILES, brands, buildOtherProfile, familiesInGroup, otherProfileId, clockHour, eqKnobHour, eqKnobTurn, getProfile, parseProfile, pickEqBand, bandReach, eqBandsFor, monitorSends, profilesForBrand, resolveProfile, validateProfile } from "./index";

const schema = JSON.parse(readFileSync(new URL("../profile.schema.json", import.meta.url), "utf8")) as object;
const ajv = new Ajv2020({ allErrors: true });
const validateWithSchema = ajv.compile(schema);

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe("profile set", () => {
  it("ships the families the plan names plus a generic analog and digital", () => {
    const ids = new Set(PROFILES.map((p) => p.id));
    for (const id of [
      "yamaha-mg", "yamaha-mg-large", "mackie-profx", "mackie-profx-large", "mackie-vlz", "soundcraft-epm", "soundcraft-signature", "soundcraft-signature-large",
      "behringer-xenyx", "behringer-xenyx-qx", "behringer-xenyx-ufx", "allen-heath-zed", "generic-powered", "generic-analog",
      "behringer-xr18", "behringer-x32", "behringer-wing", "behringer-flow8", "allen-heath-qu", "allen-heath-qu-567", "allen-heath-sq", "allen-heath-cq",
      "yamaha-tf", "yamaha-dm3", "yamaha-ls9", "yamaha-cl", "presonus-studiolive", "soundcraft-ui", "soundcraft-si", "generic-digital",
    ]) expect(ids.has(id), id).toBe(true);
    expect(ids.size).toBe(PROFILES.length);
  });

  it("every profile passes the JSON Schema and the run-time check", () => {
    for (const p of PROFILES) {
      expect(validateWithSchema(p), `${p.id}: ${ajv.errorsText(validateWithSchema.errors)}`).toBe(true);
      expect(validateProfile(p).errors).toEqual([]);
    }
  });

  it("no profile claims to be verified until someone checks the real desk", () => {
    // The manuals could not be read when these were written, so nothing may say it was checked.
    for (const p of PROFILES) expect(p.verified, p.id).toBe(false);
  });

  it("every profile either names its sources or says it is a stand-in", () => {
    for (const p of PROFILES) expect(p.specSource.length > 0 || p.todo.length > 0, p.id).toBe(true);
  });

  it("every group on the Mixer screen has families, and every family sits in a group", () => {
    for (const g of GROUPS) expect(familiesInGroup(g.id).length, g.id).toBeGreaterThan(0);
    for (const p of PROFILES) expect(GROUPS.some((g) => g.id === p.group), p.id).toBe(true);
  });

  it("the Yamaha TF and DM3 carry their one-knob shortcuts", () => {
    expect(getProfile("yamaha-tf")?.oneKnob?.eq?.options).toEqual(["Vocal", "Intensity"]);
    expect(getProfile("yamaha-dm3")?.oneKnob?.comp?.name).toBe("1-knob COMP");
  });

  it("the Qu 5, 6 and 7 have a feedback assistant and the older Qu do not", () => {
    expect(getProfile("allen-heath-qu-567")?.mainEq.feedbackAssistant).toBe(true);
    expect(getProfile("allen-heath-qu")?.mainEq.feedbackAssistant).toBe(false);
  });

  it("a sweep is only used where a fixed pitch was not known, never guessed", () => {
    // An unknown pitch must carry a todo so the gap shows up in review.
    for (const p of PROFILES.filter((x) => x.kind === "analog")) {
      const swept = p.channelEq.bands.some((b) => b.frequency.mode === "sweep");
      if (swept && p.todo.length === 0) throw new Error(`${p.id} sweeps with no todo`);
    }
  });

  it("analog desks use clock knobs and digital desks do not", () => {
    for (const p of PROFILES) expect(p.knobs.style).toBe(p.kind === "analog" ? "clock" : "digital");
  });

  it("brands list ends with Not sure and each named brand has a profile", () => {
    const list = brands();
    expect(list[list.length - 1]).toBe("Not sure");
    for (const b of list.slice(0, -1)) expect(profilesForBrand(b).length).toBeGreaterThan(0);
  });
});

describe("validation", () => {
  it("the schema and the run-time check both reject the same broken profiles", () => {
    const base = getProfile("yamaha-mg");
    if (!base) throw new Error("missing profile");
    const broken: Array<(p: Record<string, unknown>) => void> = [
      (p) => delete p["channelEq"],
      (p) => (p["kind"] = "hybrid"),
      (p) => (p["stepLimitDb"] = 40),
      (p) => (p["id"] = "Bad Id"),
      (p) => (p["schemaVersion"] = 2),
      (p) => ((p["channels"] as Record<string, unknown>)["count"] = 1000),
    ];
    for (const mutate of broken) {
      const copy = clone(base) as unknown as Record<string, unknown>;
      mutate(copy);
      expect(validateWithSchema(copy)).toBe(false);
      expect(validateProfile(copy).ok).toBe(false);
    }
  });

  it("explains what is wrong", () => {
    const copy = clone(getProfile("yamaha-mg")) as unknown as Record<string, unknown>;
    (copy["channelEq"] as { bands: unknown[] }).bands = [];
    expect(() => parseProfile(copy)).toThrow(/channelEq.bands/);
  });

  it("rejects a sweep with minimum above maximum and a digital desk with clock knobs", () => {
    const copy = clone(getProfile("behringer-xr18")) as unknown as { channelEq: { bands: Array<{ frequency: object }> }; knobs: { style: string } };
    copy.channelEq.bands[0]!.frequency = { mode: "sweep", minHz: 500, maxHz: 100 };
    copy.knobs.style = "clock";
    const result = validateProfile(copy);
    expect(result.errors.join(" ")).toMatch(/minHz < maxHz/);
    expect(result.errors.join(" ")).toMatch(/digital mixer/);
  });
});

describe("resolveProfile", () => {
  it("finds the family from a typed model", () => {
    expect(resolveProfile("Behringer", "XR18").id).toBe("behringer-xr18");
    expect(resolveProfile("Behringer", "Xenyx QX1204USB").id).toBe("behringer-xenyx-qx");
    expect(resolveProfile("Yamaha", "mg16xu").id).toBe("yamaha-mg-large");
    expect(resolveProfile("Yamaha", "mg10xu").id).toBe("yamaha-mg");
  });

  it("falls back to a generic desk when unsure", () => {
    expect(resolveProfile("Not sure", "", "digital").id).toBe("generic-digital");
    expect(resolveProfile("Not sure", "", "analog").id).toBe("generic-analog");
    expect(resolveProfile("Nobody", "?").id).toBe("generic-analog");
  });
});

describe("Other", () => {
  const knobs = { kind: "analog", toneKnobs: 3, midSweeps: true, graphicEq: false } as const;

  it("builds a valid profile from four answers and rebuilds it from the id alone", () => {
    const built = buildOtherProfile(knobs);
    expect(built.id).toBe("other-analog-3-1-0");
    expect(validateWithSchema(built), ajv.errorsText(validateWithSchema.errors)).toBe(true);
    expect(getProfile(built.id)).toEqual(built);
  });

  it("two tone knobs is bass and treble only, four is two mids", () => {
    expect(buildOtherProfile({ ...knobs, toneKnobs: 2 }).channelEq.bands.map((b) => b.id)).toEqual(["low", "high"]);
    expect(buildOtherProfile({ ...knobs, toneKnobs: 4 }).channelEq.bands.map((b) => b.id)).toEqual(["low", "lomid", "himid", "high"]);
  });

  it("a mid that does not sweep stays fixed, one that does is a sweep with a todo", () => {
    const fixed = buildOtherProfile({ ...knobs, midSweeps: false });
    expect(fixed.channelEq.bands.find((b) => b.id === "mid")?.frequency.mode).toBe("fixed");
    const swept = buildOtherProfile(knobs);
    expect(swept.channelEq.bands.find((b) => b.id === "mid")?.frequency.mode).toBe("sweep");
    expect(swept.todo.length).toBeGreaterThan(0);
  });

  it("a graphic EQ on the mains is recorded and a phone desk uses digital knobs", () => {
    expect(buildOtherProfile({ ...knobs, graphicEq: true }).mainEq.type).toBe("geq");
    const digital = buildOtherProfile({ kind: "digital", toneKnobs: 4, midSweeps: true, graphicEq: true });
    expect(digital.knobs.style).toBe("digital");
    expect(digital.id).toBe(otherProfileId({ kind: "digital", toneKnobs: 2, midSweeps: true, graphicEq: true }));
  });

  it("an id that is not a real answer set is not a profile", () => {
    expect(getProfile("other-analog-9-1-0")).toBeUndefined();
  });
});

describe("knob positions", () => {
  it("flat is 12 o'clock and the extremes are 7 and 5", () => {
    const mid = getProfile("generic-analog")!.channelEq.bands[1]!;
    expect(eqKnobHour(mid, 270, 0)).toBe(12);
    expect(eqKnobHour(mid, 270, -15)).toBe(7);
    expect(eqKnobHour(mid, 270, 15)).toBe(5);
  });

  it("a 3 dB cut on a plus or minus 15 dB knob is about an hour left of centre", () => {
    const mid = getProfile("yamaha-mg")!.channelEq.bands[1]!;
    expect(eqKnobHour(mid, 270, -3)).toBe(11);
    expect(eqKnobHour(mid, 270, -6)).toBe(10);
    expect(eqKnobHour(mid, 270, -100)).toBe(7);
  });

  it("a turn is relative, left for a cut and right for a boost, at least an hour", () => {
    const mid = getProfile("yamaha-mg")!.channelEq.bands[1]!;
    expect(eqKnobTurn(mid, 270, -3)).toEqual({ direction: "left", hours: 1 });
    expect(eqKnobTurn(mid, 270, -6)).toEqual({ direction: "left", hours: 2 });
    expect(eqKnobTurn(mid, 270, 6)).toEqual({ direction: "right", hours: 2 });
    expect(eqKnobTurn(mid, 270, -100).hours).toBe(5);
    expect(eqKnobTurn(mid, 270, -0.5).hours).toBe(1);
  });

  it("wraps hours onto the clock face", () => {
    expect(clockHour(0)).toBe(12);
    expect(clockHour(-180)).toBe(6);
    expect(clockHour(30)).toBe(1);
  });
});

const bell = (hz: number) => ({ id: "mid", name: "MID", shape: "bell" as const, frequency: { mode: "fixed" as const, hz }, gainRangeDb: [-15, 15] as [number, number], hasQ: false });
const shelfLow = (hz: number) => ({ id: "low", name: "LOW", shape: "shelf-low" as const, frequency: { mode: "fixed" as const, hz }, gainRangeDb: [-15, 15] as [number, number], hasQ: false });
const shelfHigh = (hz: number) => ({ id: "high", name: "HIGH", shape: "shelf-high" as const, frequency: { mode: "fixed" as const, hz }, gainRangeDb: [-15, 15] as [number, number], hasQ: false });
const sweepBand = (minHz: number, maxHz: number, shape: "bell" | "shelf-low" = "bell") => ({ id: "mid", name: "MID", shape, frequency: { mode: "sweep" as const, minHz, maxHz }, gainRangeDb: [-15, 15] as [number, number], hasQ: true });

describe("bandReach", () => {
  it("a sweep band reaches everything in its range at full fixability", () => {
    expect(bandReach(sweepBand(250, 5000), 250)).toEqual({ reachable: true, fixability: 1 });
    expect(bandReach(sweepBand(250, 5000), 1000)).toEqual({ reachable: true, fixability: 1 });
    expect(bandReach(sweepBand(250, 5000), 5000)).toEqual({ reachable: true, fixability: 1 });
    expect(bandReach(sweepBand(20, 20000, "shelf-low"), 300)).toEqual({ reachable: true, fixability: 1 });
  });
  it("a sweep band reaches a third of an octave past either end, at 0.8, and no further", () => {
    expect(bandReach(sweepBand(250, 5000), 250 / 2 ** (1 / 3) + 0.01)).toEqual({ reachable: true, fixability: 0.8 });
    expect(bandReach(sweepBand(250, 5000), 5000 * 2 ** (1 / 3) - 1)).toEqual({ reachable: true, fixability: 0.8 });
    expect(bandReach(sweepBand(250, 5000), 250 / 2 ** (1 / 3) - 1)).toEqual({ reachable: false });
    expect(bandReach(sweepBand(250, 5000), 5000 * 2 ** (1 / 3) + 10)).toEqual({ reachable: false });
  });
  it("a fixed bell reaches half an octave at 0.85, one octave at 0.6, and no further", () => {
    expect(bandReach(bell(2500), 2500)).toEqual({ reachable: true, fixability: 0.85 });
    expect(bandReach(bell(2500), 2500 * Math.SQRT2)).toEqual({ reachable: true, fixability: 0.85 });
    expect(bandReach(bell(2500), 2500 / Math.SQRT2 - 1)).toEqual({ reachable: true, fixability: 0.6 });
    expect(bandReach(bell(2500), 1250)).toEqual({ reachable: true, fixability: 0.6 });
    expect(bandReach(bell(2500), 5000)).toEqual({ reachable: true, fixability: 0.6 });
    expect(bandReach(bell(2500), 1000)).toEqual({ reachable: false });
    expect(bandReach(bell(2500), 500)).toEqual({ reachable: false });
  });
  it("a fixed low shelf reaches at and below its corner at 0.85, half an octave above at 0.6, and no further", () => {
    expect(bandReach(shelfLow(100), 60)).toEqual({ reachable: true, fixability: 0.85 });
    expect(bandReach(shelfLow(100), 100)).toEqual({ reachable: true, fixability: 0.85 });
    expect(bandReach(shelfLow(100), 141)).toEqual({ reachable: true, fixability: 0.6 });
    expect(bandReach(shelfLow(100), 142)).toEqual({ reachable: false });
    expect(bandReach(shelfLow(100), 300)).toEqual({ reachable: false });
  });
  it("a fixed high shelf reaches at and above its corner at 0.85, half an octave below at 0.6, and no further", () => {
    expect(bandReach(shelfHigh(10000), 16000)).toEqual({ reachable: true, fixability: 0.85 });
    expect(bandReach(shelfHigh(10000), 10000)).toEqual({ reachable: true, fixability: 0.85 });
    expect(bandReach(shelfHigh(10000), 7100)).toEqual({ reachable: true, fixability: 0.6 });
    expect(bandReach(shelfHigh(10000), 7000)).toEqual({ reachable: false });
    expect(bandReach(shelfHigh(10000), 2500)).toEqual({ reachable: false });
  });
  it("caps fixability at 0.6 when the ranges are not from a source", () => {
    expect(bandReach(sweepBand(100, 8000), 1000, { rangesUnsourced: true })).toEqual({ reachable: true, fixability: 0.6 });
    expect(bandReach(bell(2500), 3000, { rangesUnsourced: true })).toEqual({ reachable: true, fixability: 0.6 });
    expect(bandReach(bell(2500), 3000, { rangesUnsourced: false })).toEqual({ reachable: true, fixability: 0.85 });
  });
});

describe("pickEqBand", () => {
  it("uses the sweepable band for a pitch in its range, on a channel with a sweep", () => {
    const choice = pickEqBand(getProfile("allen-heath-zed")!, 300)!;
    // Without a strip layout the MID is not known to be on this channel, so only shelves are used.
    expect(choice).toBeNull();
    const swept = pickEqBand(getProfile("soundcraft-signature")!, 300, 2)!;
    expect(swept.band.id).toBe("mid");
    expect(swept.exact).toBe(true);
    expect(swept.fixability).toBe(1);
  });

  it("on the Yamaha MG10XU, 500 Hz is out of reach of every knob, on a mono and on a stereo channel and on an unknown one", () => {
    const mg = getProfile("yamaha-mg")!;
    expect(pickEqBand(mg, 500)).toBeNull();
    expect(pickEqBand(mg, 500, 1)).toBeNull();
    expect(pickEqBand(mg, 500, 6)).toBeNull();
  });

  it("on the MG10XU, keys mud at 300 Hz and keys at 800 Hz have no knob either", () => {
    const mg = getProfile("yamaha-mg")!;
    expect(pickEqBand(mg, 300, 3)).toBeNull();
    expect(pickEqBand(mg, 800, 3)).toBeNull();
  });

  it("the MG10XU MID is only offered on its mono channels", () => {
    const mg = getProfile("yamaha-mg")!;
    expect(eqBandsFor(mg, 2).map((b) => b.id)).toEqual(["low", "mid", "high"]);
    expect(eqBandsFor(mg, 6).map((b) => b.id)).toEqual(["low", "high"]);
    expect(eqBandsFor(mg, null).map((b) => b.id)).toEqual(["low", "high"]);
    expect(pickEqBand(mg, 3000, 1)!.band.id).toBe("mid");
    expect(pickEqBand(mg, 3000, 6)).toBeNull();
  });

  it("an analog family with no strips offers only its shelves", () => {
    expect(eqBandsFor(getProfile("behringer-xenyx")!, 1).map((b) => b.id)).toEqual(["low", "high"]);
  });

  it("a digital desk has the same four bands on every input", () => {
    expect(eqBandsFor(getProfile("behringer-xr18")!, 7).map((b) => b.id)).toEqual(["low", "lomid", "himid", "high"]);
  });

  it("prefers a bell to a shelf on a digital desk", () => {
    const choice = pickEqBand(getProfile("behringer-xr18")!, 300)!;
    expect(choice.band.shape).toBe("bell");
    expect(choice.exact).toBe(true);
  });

  it("among bands that sweep the same range, the one nearest its usual place takes the pitch", () => {
    const xr = getProfile("behringer-xr18")!;
    expect(pickEqBand(xr, 300)!.band.id).toBe("lomid");
    expect(pickEqBand(xr, 3000)!.band.id).toBe("himid");
  });

  it("a harsh voice at 3 kHz stays on the 2.5 kHz MID, a quarter octave away", () => {
    const choice = pickEqBand(getProfile("yamaha-mg")!, 3000, 1)!;
    expect(choice.band.id).toBe("mid");
    expect(choice.octavesAway).toBeLessThan(0.3);
    expect(choice.fixability).toBe(0.85);
  });

  it("sends 10 kHz to the high shelf on the MG", () => {
    expect(pickEqBand(getProfile("yamaha-mg")!, 10000, 1)!.band.id).toBe("high");
  });

  it("the highest fixability wins; a tie goes to the nearer band", () => {
    const profile = clone(getProfile("yamaha-mg")!);
    profile.strips = [{ id: "x", name: "x", channels: "any", bands: [bell(2000), { ...bell(3000), id: "mid2" }] }];
    // 2.5 kHz is a quarter-octave-ish from both; 2.2 kHz is nearer the first.
    expect(pickEqBand(profile, 2200, 1)!.band.id).toBe("mid");
    expect(pickEqBand(profile, 2800, 1)!.band.id).toBe("mid2");
  });

  it("a profile with unsourced ranges is capped at 0.6", () => {
    const choice = pickEqBand(getProfile("soundcraft-signature-large")!, 1000, 1);
    // No strips and analog: shelves only, so nothing reaches 1 kHz; the cap is checked on a profile with a strip.
    expect(choice).toBeNull();
    const withStrip = clone(getProfile("soundcraft-signature-large")!);
    withStrip.strips = [{ id: "all", name: "all", channels: "any", bands: withStrip.channelEq.bands }];
    expect(pickEqBand(withStrip, 1000, 1)!.fixability).toBe(0.6);
  });

  it("any band chosen, on any profile, any channel and any of the usual pitches, is reachable under the rule", () => {
    for (const p of PROFILES) {
      for (const hz of [100, 200, 300, 500, 800, 1250, 2000, 3150, 5000, 8000]) {
        for (const channel of [undefined, 1, 4, 6, 12]) {
          const choice = pickEqBand(p, hz, channel);
          if (choice === null) continue;
          const reach = bandReach(choice.band, hz, { rangesUnsourced: p.rangesUnsourced });
          expect(reach.reachable, `${p.id} ${hz} Hz channel ${channel}`).toBe(true);
          if (reach.reachable) expect(choice.fixability).toBe(reach.fixability);
          // No chosen band is more than an octave from the pitch.
          expect(choice.octavesAway, `${p.id} ${hz} Hz`).toBeLessThanOrEqual(1 + 1e-9);
        }
      }
    }
  });
});

describe("strips", () => {
  it("every strip range is inside the desk, and strips do not overlap", () => {
    for (const p of PROFILES) {
      const ranges = (p.strips ?? []).filter((s) => s.channels !== "any").map((s) => s.channels as [number, number]);
      for (const [a, b] of ranges) expect(a <= b, p.id).toBe(true);
      const sorted = [...ranges].sort((x, y) => x[0] - y[0]);
      sorted.slice(1).forEach((r, i) => expect(r[0] > sorted[i]![1], `${p.id} strips overlap`).toBe(true));
    }
  });
  it("the Signature 12 has a fixed 1 kHz MID on channels 11 and 12 and a swept one on the rest", () => {
    const s = getProfile("soundcraft-signature")!;
    expect(eqBandsFor(s, 11).find((b) => b.id === "mid")?.frequency).toEqual({ mode: "fixed", hz: 1000 });
    expect(eqBandsFor(s, 3).find((b) => b.id === "mid")?.frequency).toEqual({ mode: "sweep", minHz: 140, maxHz: 3000 });
  });
  it("the Signature 16 and 22 mids are marked as unsourced stand-ins with the widest sweep", () => {
    const s = getProfile("soundcraft-signature-large")!;
    expect(s.rangesUnsourced).toBe(true);
    for (const id of ["lomid", "himid"]) expect(s.channelEq.bands.find((b) => b.id === id)?.frequency).toEqual({ mode: "sweep", minHz: 100, maxHz: 8000 });
    expect(s.todo.length).toBeGreaterThan(0);
  });
  it("a profile with unsourced ranges has a todo that says so", () => {
    for (const p of PROFILES.filter((x) => x.rangesUnsourced)) expect(p.todo.length, p.id).toBeGreaterThan(0);
  });
  it("a described analog desk has the bands the person said on every channel", () => {
    const built = buildOtherProfile({ kind: "analog", toneKnobs: 3, midSweeps: false, graphicEq: false });
    expect(eqBandsFor(built, 9).map((b) => b.id)).toEqual(["low", "mid", "high"]);
  });
});

describe("monitorSends", () => {
  it("gives an aux or a bus and never an effects send", () => {
    expect(monitorSends(getProfile("behringer-xr18")!).map((s) => s.id)).toEqual(["bus1", "bus2", "bus3", "bus4", "bus5", "bus6"]);
    expect(monitorSends(getProfile("yamaha-mg")!).map((s) => s.id)).toEqual(["aux1"]);
  });
  it("every profile with monitors has at least one monitor send, except a stand-in powered desk with none listed", () => {
    for (const p of PROFILES) expect(monitorSends(p).length, p.id).toBeGreaterThan(0);
  });
});
