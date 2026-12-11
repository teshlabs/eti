import allenHeathCq from "../profiles/allen-heath-cq.json";
import allenHeathQu from "../profiles/allen-heath-qu.json";
import allenHeathQu567 from "../profiles/allen-heath-qu-567.json";
import allenHeathSq from "../profiles/allen-heath-sq.json";
import allenHeathZed from "../profiles/allen-heath-zed.json";
import behringerFlow8 from "../profiles/behringer-flow8.json";
import behringerWing from "../profiles/behringer-wing.json";
import behringerX32 from "../profiles/behringer-x32.json";
import behringerXenyx from "../profiles/behringer-xenyx.json";
import behringerXenyxQx from "../profiles/behringer-xenyx-qx.json";
import behringerXenyxUfx from "../profiles/behringer-xenyx-ufx.json";
import behringerXr18 from "../profiles/behringer-xr18.json";
import genericAnalog from "../profiles/generic-analog.json";
import genericDigital from "../profiles/generic-digital.json";
import genericPowered from "../profiles/generic-powered.json";
import mackieProfx from "../profiles/mackie-profx.json";
import mackieProfxLarge from "../profiles/mackie-profx-large.json";
import mackieVlz from "../profiles/mackie-vlz.json";
import presonusStudiolive from "../profiles/presonus-studiolive.json";
import soundcraftEpm from "../profiles/soundcraft-epm.json";
import soundcraftSi from "../profiles/soundcraft-si.json";
import soundcraftSignature from "../profiles/soundcraft-signature.json";
import soundcraftSignatureLarge from "../profiles/soundcraft-signature-large.json";
import soundcraftUi from "../profiles/soundcraft-ui.json";
import yamahaCl from "../profiles/yamaha-cl.json";
import yamahaDm3 from "../profiles/yamaha-dm3.json";
import yamahaLs9 from "../profiles/yamaha-ls9.json";
import yamahaMg from "../profiles/yamaha-mg.json";
import yamahaMgLarge from "../profiles/yamaha-mg-large.json";
import yamahaTf from "../profiles/yamaha-tf.json";
import type { EqBand, MixerGroup, MixerProfile } from "./types";
import { parseProfile } from "./validate";

/** Every shipped profile, checked when the package loads so a bad file can never reach a volunteer. */
export const PROFILES: readonly MixerProfile[] = [allenHeathCq, allenHeathQu, allenHeathQu567, allenHeathSq, allenHeathZed, behringerFlow8, behringerWing, behringerX32, behringerXenyx, behringerXenyxQx, behringerXenyxUfx, behringerXr18, genericAnalog, genericDigital, genericPowered, mackieProfx, mackieProfxLarge, mackieVlz, presonusStudiolive, soundcraftEpm, soundcraftSi, soundcraftSignature, soundcraftSignatureLarge, soundcraftUi, yamahaCl, yamahaDm3, yamahaLs9, yamahaMg, yamahaMgLarge, yamahaTf].map(parseProfile);

/** The rows on the Mixer screen, in the order a volunteer scans them. */
export const GROUPS: ReadonlyArray<{ id: MixerGroup; label: string }> = [
  { id: "analog", label: "Analog" },
  { id: "behringer-midas", label: "Behringer and Midas digital" },
  { id: "allen-heath", label: "Allen & Heath digital" },
  { id: "yamaha", label: "Yamaha digital" },
  { id: "others", label: "Others" },
];

export interface OtherAnswers {
  /** A desk with knobs, or a mixer controlled from a phone or tablet. */
  kind: "analog" | "digital";
  /** How many tone knobs a channel has: 2, 3 or 4. Ignored for a digital desk. */
  toneKnobs: 2 | 3 | 4;
  /** Whether a mid knob changes pitch as well as level. */
  midSweeps: boolean;
  /** Whether the main outputs have a graphic EQ. */
  graphicEq: boolean;
}

const OTHER_ID = /^other-(analog|digital)-([234])-([01])-([01])$/;

export function otherProfileId(a: OtherAnswers): string {
  return `other-${a.kind}-${a.kind === "digital" ? 4 : a.toneKnobs}-${a.midSweeps ? 1 : 0}-${a.graphicEq ? 1 : 0}`;
}

function otherAnswers(id: string): OtherAnswers | undefined {
  const m = OTHER_ID.exec(id);
  if (!m) return undefined;
  return { kind: m[1] as "analog" | "digital", toneKnobs: Number(m[2]) as 2 | 3 | 4, midSweeps: m[3] === "1", graphicEq: m[4] === "1" };
}

/**
 * A profile built from four plain questions, for a desk nobody has described. The id carries
 * the answers so the Worker, which only receives an id, can rebuild exactly the same profile.
 * Frequencies nobody has told us stay as the widest sensible sweep: guessing a fixed pitch
 * would tell a volunteer to turn a knob that does something else.
 */
export function buildOtherProfile(a: OtherAnswers): MixerProfile {
  const digital = a.kind === "digital";
  const gains: [number, number] = [-15, 15];
  const bands: EqBand[] = [];
  if (digital) {
    bands.push(
      { id: "low", name: "Low", shape: "shelf-low", frequency: { mode: "sweep", minHz: 20, maxHz: 20000 }, gainRangeDb: gains, hasQ: false },
      { id: "lomid", name: "Low mid", shape: "bell", frequency: { mode: "sweep", minHz: 20, maxHz: 20000 }, gainRangeDb: gains, hasQ: true },
      { id: "himid", name: "High mid", shape: "bell", frequency: { mode: "sweep", minHz: 20, maxHz: 20000 }, gainRangeDb: gains, hasQ: true },
      { id: "high", name: "High", shape: "shelf-high", frequency: { mode: "sweep", minHz: 20, maxHz: 20000 }, gainRangeDb: gains, hasQ: false },
    );
  } else {
    const mid = (id: string, name: string): EqBand => ({
      id,
      name,
      shape: "bell",
      frequency: a.midSweeps ? { mode: "sweep", minHz: 100, maxHz: 8000 } : { mode: "fixed", hz: 2500 },
      gainRangeDb: gains,
      hasQ: false,
    });
    if (a.toneKnobs >= 3) {
      bands.push({ id: "low", name: "LOW", shape: "shelf-low", frequency: { mode: "fixed", hz: 80 }, gainRangeDb: gains, hasQ: false });
      if (a.toneKnobs === 4) bands.push(mid("lomid", "LO MID"));
      bands.push(mid(a.toneKnobs === 4 ? "himid" : "mid", a.toneKnobs === 4 ? "HI MID" : "MID"));
      bands.push({ id: "high", name: "HIGH", shape: "shelf-high", frequency: { mode: "fixed", hz: 12000 }, gainRangeDb: gains, hasQ: false });
    } else {
      bands.push(
        { id: "low", name: "BASS", shape: "shelf-low", frequency: { mode: "fixed", hz: 100 }, gainRangeDb: gains, hasQ: false },
        { id: "high", name: "TREBLE", shape: "shelf-high", frequency: { mode: "fixed", hz: 10000 }, gainRangeDb: gains, hasQ: false },
      );
    }
  }
  const base = {
    schemaVersion: 3 as const,
    id: otherProfileId(a),
    brand: "Not sure",
    model: "Other",
    models: ["Other"],
    family: "Other",
    group: (digital ? "others" : "analog") as MixerGroup,
    kind: a.kind,
    summary: digital ? "Digital mixer, described by you. Tips use the names on its screen." : "Analog mixer, described by you. Tips use knobs and clock positions.",
    verified: false,
    channels: { count: digital ? 16 : 12 },
    gain: { name: digital ? "Gain" : "GAIN", minDb: digital ? -12 : 0, maxDb: digital ? 60 : 50 },
    lowCut: digital ? { available: true, type: "sweep" as const, minHz: 20, maxHz: 400 } : { available: true, type: "switch" as const, hz: 80 },
    vocabulary: { mainOutput: digital ? "Main LR" : "main faders", lowCut: "low cut", gain: "gain", aux: digital ? "bus" : "aux" },
    channelEq: { bands },
    // The person said what a channel has, so every channel of a described analog desk has it.
    ...(digital ? {} : { strips: [{ id: "channel", name: "Every channel", channels: "any" as const, bands }] }),
    fader: { name: "channel fader", minDb: digital ? -90 : -80, maxDb: 10, unityDb: 0 },
    sends: digital
      ? [1, 2, 3, 4].map((i) => ({ id: `bus${i}`, name: `Bus ${i}`, kind: "bus" as const }))
      : [
          { id: "aux1", name: "Aux 1", kind: "aux" as const },
          { id: "aux2", name: "Aux 2 / FX", kind: "fx" as const },
        ],
    mains: { name: digital ? "Main LR" : "main faders" },
    knobs: digital ? { style: "digital" as const } : { style: "clock" as const, spanDegrees: 270 },
    mainEq: a.graphicEq
      ? { type: "geq" as const, bands: 31, where: "on the main outputs", feedbackAssistant: false }
      : { type: "none" as const, bands: 0, where: "", feedbackAssistant: false },
    stepLimitDb: 3,
    specSource: [],
    todo: ["Built from four answers. Every pitch is a guess until the mixer is named."],
    notes: "",
  };
  return parseProfile(digital ? { ...base, app: "the mixer app" } : base);
}

export function getProfile(id: string): MixerProfile | undefined {
  const shipped = PROFILES.find((p) => p.id === id);
  if (shipped) return shipped;
  const other = otherAnswers(id);
  return other ? buildOtherProfile(other) : undefined;
}

/** Families in one group, in the order they are listed. */
export function familiesInGroup(group: MixerGroup): MixerProfile[] {
  return PROFILES.filter((p) => p.group === group && p.model !== "Generic analog" && p.model !== "Generic digital");
}

/** Brand names in the order the older Mixer screen used them; kept so saved rows still read. */
export function brands(): string[] {
  const named = [...new Set(PROFILES.map((p) => p.brand).filter((b) => b !== "Not sure"))];
  return [...named, "Not sure"];
}

export function profilesForBrand(brand: string): MixerProfile[] {
  return PROFILES.filter((p) => p.brand === brand);
}

/**
 * The profile for a brand and typed model name, used to read mixer rows saved before
 * families existed. A model name that is listed wins; otherwise the first family of the
 * brand; otherwise a generic desk of the right kind.
 */
export function resolveProfile(brand: string, modelText: string, fallbackKind: "analog" | "digital" = "analog"): MixerProfile {
  const inBrand = brand === "Not sure" ? [] : profilesForBrand(brand);
  const text = modelText.trim().toLowerCase();
  if (inBrand.length > 0) {
    // The longest listed name that fits wins, so "QX1204USB" is not read as "X1204USB".
    let byModel: MixerProfile | undefined;
    let bestLen = 0;
    for (const p of inBrand) {
      for (const m of p.models) {
        const name = m.toLowerCase();
        if (text === "" || !(text.includes(name) || name.includes(text))) continue;
        if (name.length > bestLen) {
          bestLen = name.length;
          byModel = p;
        }
      }
    }
    if (byModel) return byModel;
    const first = inBrand[0];
    if (first) return first;
  }
  const generic = getProfile(fallbackKind === "digital" ? "generic-digital" : "generic-analog");
  if (!generic) throw new Error("Generic profiles are always shipped");
  return generic;
}
