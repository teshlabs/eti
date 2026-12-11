import { canonicalRole } from "@eti/knowledge";
import { brands, buildOtherProfile, getProfile, monitorSends, resolveProfile, type MixerProfile, type OtherAnswers } from "@eti/mixers";
import { INPUT_CATEGORIES, SPEAKER_IDS, UNSPLIT_DRUMS, type Connection, type InputItem } from "./inputs";
import type { InputsRecord } from "./setup";

/**
 * Step 2 of setup: the mixer, the gear around it, and which input sits on which channel.
 * The channel list starts from the inputs in step 1 so the volunteer only corrects it.
 */

export interface ChannelLabel {
  n: number;
  /** What kind of input this is (main-voice, backing, keys, snare...), so the engine can find "the keyboard channel". */
  role: string;
  /** What the volunteer sees and may rename. */
  name: string;
  /** Plugged in or miked, for the inputs where it changes the advice. Unknown until the volunteer says. */
  connection?: Connection;
}

export interface Gear {
  /** Graphic EQ on the main speakers. */
  geq: boolean;
  /** The sub has its own level, on an aux or on its amp. */
  subAux: boolean;
  /** An outboard compressor. */
  comp: boolean;
}

/** Which send feeds a stage monitor. One entry per stage monitor counted in Setup. */
export interface MonitorFeed {
  monitor: string;
  send: string;
}

/** Where the sub gets its sound: its own bus, the main output, or a level knob on its own amplifier. */
export type SubFeed = { kind: "bus"; send: string } | { kind: "main" } | { kind: "own-knob" };

export interface MixerRecord {
  /** Kept from the profile so a row still reads in a build that has not met the family. */
  brand: string;
  model: string;
  /** Only used to read rows saved before families existed. */
  genericKind: "analog" | "digital";
  /** The family the volunteer picked. Rows saved before families existed have none and are resolved from brand and model. */
  familyId?: string;
  profileId: string;
  /** The four answers of the "Other" flow. When present they define the profile. */
  other?: OtherAnswers;
  gear: Gear;
  channels: ChannelLabel[];
  /** One entry per stage monitor counted in Setup, saying which bus or aux feeds it. */
  monitorFeeds: MonitorFeed[];
  /** Where the sub is fed from. Absent until the volunteer says. */
  subFeed?: SubFeed;
  updatedAt: number;
}

// The order follows the catalogue: voices first, then drums, keys, strings and the rest.
const ORDER: readonly InputItem[] = [...INPUT_CATEGORIES.filter((c) => !c.speakers).flatMap((c) => c.items), UNSPLIT_DRUMS];

function channelName(item: InputItem, count: number, position: number): string {
  return count > 1 ? `${item.singular} ${position + 1}` : item.singular;
}

export function channelsFromInputs(inputs: InputsRecord): ChannelLabel[] {
  const out: ChannelLabel[] = [];
  for (const item of ORDER) {
    if (SPEAKER_IDS.has(item.id)) continue;
    const count = inputs.counts[item.id] ?? 0;
    const connection = inputs.connections[item.id];
    for (let i = 0; i < count; i++) {
      out.push({ n: out.length + 1, role: item.role, name: channelName(item, count, i), ...(connection ? { connection } : {}) });
    }
  }
  for (const extra of inputs.extras) {
    for (let i = 0; i < extra.count; i++) out.push({ n: out.length + 1, role: "other", name: extra.count > 1 ? `${extra.name} ${i + 1}` : extra.name });
  }
  return out;
}

function defaultName(role: string, count: number, position: number): string | null {
  const item = ORDER.find((o) => o.role === role);
  return item ? channelName(item, count, position) : null;
}

/**
 * Bring a saved channel list in line with changed counts without losing renames. A channel
 * keeps a name the volunteer typed if the same role is still there at the same place among
 * its kind; a name that was only the automatic one follows the new counts.
 */
export function reconcileChannels(existing: ChannelLabel[], inputs: InputsRecord): ChannelLabel[] {
  const wanted = channelsFromInputs(inputs);
  const oldByRole = new Map<string, ChannelLabel[]>();
  for (const e of existing) oldByRole.set(canonicalRole(e.role), [...(oldByRole.get(canonicalRole(e.role)) ?? []), e]);
  const seen = new Map<string, number>();
  return wanted.map((w, i) => {
    const position = seen.get(w.role) ?? 0;
    seen.set(w.role, position + 1);
    const olds = oldByRole.get(w.role) ?? [];
    const old = olds[position];
    const automatic = old === undefined ? null : defaultName(w.role, olds.length, position);
    const renamed = old !== undefined && automatic !== null && old.name !== automatic;
    return { n: i + 1, role: w.role, name: renamed && old ? old.name : w.name, ...(w.connection ? { connection: w.connection } : {}) };
  });
}

/**
 * One feed per stage monitor, keeping what the volunteer chose where it still fits the desk. A new
 * monitor starts on the first free aux or bus (Bus 1 or Aux 1 upward), as the desk's own order has it.
 */
export function fitFeeds(existing: readonly MonitorFeed[] | undefined, count: number, profile: MixerProfile): MonitorFeed[] {
  const sends = monitorSends(profile);
  const out: MonitorFeed[] = [];
  for (let i = 0; i < count; i++) {
    const monitor = `Monitor ${i + 1}`;
    const kept = existing?.find((f) => f.monitor === monitor && sends.some((x) => x.id === f.send));
    const fallback = sends[Math.min(i, sends.length - 1)];
    if (kept) out.push({ monitor, send: kept.send });
    else if (fallback) out.push({ monitor, send: fallback.id });
  }
  return out;
}

export function stageMonitorCount(inputs: InputsRecord): number {
  return Math.max(0, Math.min(8, Math.floor(inputs.counts["stage-monitors"] ?? 0)));
}

function fitSubFeed(value: unknown, profile: MixerProfile): SubFeed | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const v = value as { kind?: unknown; send?: unknown };
  if (v.kind === "main" || v.kind === "own-knob") return { kind: v.kind };
  if (v.kind === "bus" && typeof v.send === "string" && profile.sends.some((x) => x.id === v.send && x.kind !== "fx")) return { kind: "bus", send: v.send };
  return undefined;
}

export function defaultMixer(inputs: InputsRecord, now = Date.now()): MixerRecord {
  return {
    brand: "Behringer",
    model: "XR18",
    genericKind: "digital",
    familyId: "behringer-xr18",
    profileId: "behringer-xr18",
    gear: { geq: false, subAux: (inputs.counts["subwoofers"] ?? 0) > 0, comp: false },
    channels: channelsFromInputs(inputs),
    monitorFeeds: fitFeeds(undefined, stageMonitorCount(inputs), getProfile("behringer-xr18") as MixerProfile),
    updatedAt: now,
  };
}

export function profileFor(record: Pick<MixerRecord, "brand" | "model" | "genericKind"> & { familyId?: string; other?: OtherAnswers }): MixerProfile {
  if (record.other) return buildOtherProfile(record.other);
  const picked = record.familyId === undefined ? undefined : getProfile(record.familyId);
  return picked ?? resolveProfile(record.brand, record.model, record.genericKind);
}

/** The mixer in one line for the Home and Live screens. */
export function mixerLine(record: Pick<MixerRecord, "brand" | "model" | "other">): string {
  if (record.other) return "Other mixer";
  return record.brand === "Not sure" ? "Mixer not named" : `${record.brand} ${record.model}`;
}

/** Choose a family: the record follows the profile so older readers still see a brand and model. */
export function withFamily(record: MixerRecord, profile: MixerProfile): MixerRecord {
  const rest: MixerRecord = { ...record };
  delete rest.other;
  const sub = fitSubFeed(rest.subFeed, profile);
  delete rest.subFeed;
  return { ...rest, brand: profile.brand, model: profile.model, genericKind: profile.kind, familyId: profile.id, profileId: profile.id, monitorFeeds: fitFeeds(rest.monitorFeeds, rest.monitorFeeds.length, profile), ...(sub ? { subFeed: sub } : {}) };
}

/** Choose "Other": four answers define the profile, and its id carries them to the Worker. */
export function withOther(record: MixerRecord, answers: OtherAnswers): MixerRecord {
  const profile = buildOtherProfile(answers);
  const sub = fitSubFeed(record.subFeed, profile);
  const { subFeed: _dropped, ...rest } = record;
  void _dropped;
  return { ...rest, brand: "Not sure", model: "Other", genericKind: answers.kind, familyId: profile.id, profileId: profile.id, other: answers, monitorFeeds: fitFeeds(record.monitorFeeds, record.monitorFeeds.length, profile), ...(sub ? { subFeed: sub } : {}) };
}

export const MIXER_KEY = "mixer";

function sanitiseOther(value: unknown): OtherAnswers | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const o = value as Partial<OtherAnswers>;
  if (o.kind !== "analog" && o.kind !== "digital") return undefined;
  const knobs = o.toneKnobs === 2 || o.toneKnobs === 4 ? o.toneKnobs : 3;
  return { kind: o.kind, toneKnobs: knobs, midSweeps: o.midSweeps === true, graphicEq: o.graphicEq === true };
}

export function sanitiseMixer(value: unknown, inputs: InputsRecord): MixerRecord {
  const base = defaultMixer(inputs);
  if (typeof value !== "object" || value === null) return base;
  const v = value as Partial<MixerRecord>;
  const other = sanitiseOther(v.other);
  const merged: MixerRecord = {
    brand: typeof v.brand === "string" && brands().includes(v.brand) ? v.brand : base.brand,
    model: typeof v.model === "string" ? v.model.slice(0, 40) : base.model,
    genericKind: v.genericKind === "digital" ? "digital" : "analog",
    ...(typeof v.familyId === "string" && getProfile(v.familyId) ? { familyId: v.familyId } : {}),
    ...(other ? { other } : {}),
    profileId: "",
    gear: { geq: v.gear?.geq === true, subAux: v.gear?.subAux === true, comp: v.gear?.comp === true },
    channels: Array.isArray(v.channels)
      ? v.channels.filter((c) => c && typeof c.name === "string" && typeof c.role === "string").map((c, i) => ({ n: i + 1, role: canonicalRole(c.role), name: c.name.slice(0, 30), ...(c.connection === "di" || c.connection === "miked" ? { connection: c.connection } : {}) }))
      : base.channels,
    monitorFeeds: [],
    updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : base.updatedAt,
  };
  // Rows saved before families existed carry only a brand and model; settle them onto a family once, here.
  const profile = profileFor(merged);
  merged.profileId = profile.id;
  // Rows saved before the feeds existed have none; every stage monitor counted in Setup gets the desk's first free send.
  merged.monitorFeeds = fitFeeds(Array.isArray(v.monitorFeeds) ? (v.monitorFeeds as MonitorFeed[]).filter((f) => f && typeof f.monitor === "string" && typeof f.send === "string") : undefined, stageMonitorCount(inputs), profile);
  const sub = fitSubFeed(v.subFeed, profile);
  if (sub) merged.subFeed = sub;
  if (merged.familyId === undefined && !other) {
    merged.familyId = profile.id;
    merged.brand = profile.brand;
    merged.model = typeof v.model === "string" && v.model.trim() !== "" && profile.brand !== "Not sure" ? v.model.slice(0, 40) : profile.model;
  }
  return merged;
}
