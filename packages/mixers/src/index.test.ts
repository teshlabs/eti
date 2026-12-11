import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { GROUPS, PROFILES, brands, buildOtherProfile, familiesInGroup, otherProfileId, clockHour, eqKnobHour, eqKnobTurn, getProfile, parseProfile, pickEqBand, profilesForBrand, resolveProfile, validateProfile } from "./index";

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
      (p) => (p["schemaVersion"] = 1),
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
    expect(resolveProfile("Yamaha", "mg16xu").id).toBe("yamaha-mg");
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

describe("pickEqBand", () => {
  it("uses the sweepable band for a pitch in its range", () => {
    const choice = pickEqBand(getProfile("allen-heath-zed")!, 300);
    expect(choice.band.id).toBe("mid");
    expect(choice.exact).toBe(true);
  });

  it("on a fixed three-band desk, 300 Hz goes to the low knob and is not exact", () => {
    const choice = pickEqBand(getProfile("yamaha-mg")!, 300);
    expect(choice.band.id).toBe("low");
    expect(choice.exact).toBe(false);
  });

  it("prefers a bell to a shelf on a digital desk", () => {
    const choice = pickEqBand(getProfile("behringer-xr18")!, 300);
    expect(choice.band.shape).toBe("bell");
    expect(choice.exact).toBe(true);
  });

  it("among bands that sweep the same range, the one nearest its usual place takes the pitch", () => {
    const xr = getProfile("behringer-xr18")!;
    expect(pickEqBand(xr, 300).band.id).toBe("lomid");
    expect(pickEqBand(xr, 3000).band.id).toBe("himid");
  });

  it("when a shelf and a bell are equally far off, the bell wins", () => {
    // 500 Hz is the same distance from a 100 Hz low shelf as from a 2.5 kHz mid bell.
    expect(pickEqBand(getProfile("yamaha-mg")!, 500).band.id).toBe("mid");
  });

  it("sends 10 kHz to the high shelf on a fixed desk", () => {
    expect(pickEqBand(getProfile("behringer-xenyx")!, 10000).band.id).toBe("high");
  });
});
