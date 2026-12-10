import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { PROFILES, brands, clockHour, eqKnobHour, eqKnobTurn, getProfile, parseProfile, pickEqBand, profilesForBrand, resolveProfile, validateProfile } from "./index";

const schema = JSON.parse(readFileSync(new URL("../profile.schema.json", import.meta.url), "utf8")) as object;
const ajv = new Ajv2020({ allErrors: true });
const validateWithSchema = ajv.compile(schema);

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

describe("profile set", () => {
  it("ships the families the plan names plus a generic analog and digital", () => {
    const ids = PROFILES.map((p) => p.id).sort();
    expect(ids).toEqual(
      ["allen-heath-zed", "behringer-xenyx", "behringer-xr18", "generic-analog", "generic-digital", "mackie-profx", "soundcraft-efx", "yamaha-mg"].sort(),
    );
  });

  it("every profile passes the JSON Schema and the run-time check", () => {
    for (const p of PROFILES) {
      expect(validateWithSchema(p), `${p.id}: ${ajv.errorsText(validateWithSchema.errors)}`).toBe(true);
      expect(validateProfile(p).errors).toEqual([]);
    }
  });

  it("only generic profiles claim to be verified until someone checks the real desks", () => {
    for (const p of PROFILES) expect(p.verified).toBe(p.id.startsWith("generic-"));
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
      (p) => delete p["eq"],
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
    (copy["eq"] as { bands: unknown[] }).bands = [];
    expect(() => parseProfile(copy)).toThrow(/eq.bands/);
  });

  it("rejects a sweep with minimum above maximum and a digital desk with clock knobs", () => {
    const copy = clone(getProfile("behringer-xr18")) as unknown as { eq: { bands: Array<{ frequency: object }> }; knobs: { style: string } };
    copy.eq.bands[0]!.frequency = { mode: "sweep", minHz: 500, maxHz: 100 };
    copy.knobs.style = "clock";
    const result = validateProfile(copy);
    expect(result.errors.join(" ")).toMatch(/minHz < maxHz/);
    expect(result.errors.join(" ")).toMatch(/digital mixer/);
  });
});

describe("resolveProfile", () => {
  it("finds the family from a typed model", () => {
    expect(resolveProfile("Behringer", "XR18").id).toBe("behringer-xr18");
    expect(resolveProfile("Behringer", "Xenyx QX1204USB").id).toBe("behringer-xenyx");
    expect(resolveProfile("Yamaha", "mg16xu").id).toBe("yamaha-mg");
  });

  it("falls back to a generic desk when unsure", () => {
    expect(resolveProfile("Not sure", "", "digital").id).toBe("generic-digital");
    expect(resolveProfile("Not sure", "", "analog").id).toBe("generic-analog");
    expect(resolveProfile("Nobody", "?").id).toBe("generic-analog");
  });
});

describe("knob positions", () => {
  it("flat is 12 o'clock and the extremes are 7 and 5", () => {
    const mid = getProfile("generic-analog")!.eq.bands[1]!;
    expect(eqKnobHour(mid, 270, 0)).toBe(12);
    expect(eqKnobHour(mid, 270, -15)).toBe(7);
    expect(eqKnobHour(mid, 270, 15)).toBe(5);
  });

  it("a 3 dB cut on a plus or minus 15 dB knob is about an hour left of centre", () => {
    const mid = getProfile("yamaha-mg")!.eq.bands[1]!;
    expect(eqKnobHour(mid, 270, -3)).toBe(11);
    expect(eqKnobHour(mid, 270, -6)).toBe(10);
    expect(eqKnobHour(mid, 270, -100)).toBe(7);
  });

  it("a turn is relative, left for a cut and right for a boost, at least an hour", () => {
    const mid = getProfile("yamaha-mg")!.eq.bands[1]!;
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

  it("sends 10 kHz to the high shelf on a fixed desk", () => {
    expect(pickEqBand(getProfile("behringer-xenyx")!, 10000).band.id).toBe("high");
  });
});
