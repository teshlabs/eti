import { brands, resolveProfile, type MixerProfile } from "@eti/mixers";
import type { SetupRecord } from "./setup";

/**
 * Step 2 of setup: the mixer, the gear around it, and which input sits on which channel.
 * The channel list starts from the counts in step 1 so the volunteer only corrects it.
 */

export interface ChannelLabel {
  n: number;
  /** What kind of input this is (pastor, lead, backing, keys...), so the engine can find "the keyboard channel". */
  role: string;
  /** What the volunteer sees and may rename. */
  name: string;
}

export interface Gear {
  /** Graphic EQ on the main speakers. */
  geq: boolean;
  /** The sub has its own level, on an aux or on its amp. */
  subAux: boolean;
  /** An outboard compressor. */
  comp: boolean;
}

export interface MixerRecord {
  brand: string;
  model: string;
  /** Only used when the brand is "Not sure". */
  genericKind: "analog" | "digital";
  profileId: string;
  gear: Gear;
  channels: ChannelLabel[];
  updatedAt: number;
}

// The order matches the approved design: voices first, then the band from keys to guitar.
const ORDER: Array<{ id: string; role: string; singular: string }> = [
  { id: "pastor", role: "pastor", singular: "Pastor mic" },
  { id: "lead", role: "lead", singular: "Lead vocal" },
  { id: "backing", role: "backing", singular: "Backing vocal" },
  { id: "choir", role: "choir", singular: "Choir mic" },
  { id: "keys", role: "keys", singular: "Keyboard" },
  { id: "organ", role: "organ", singular: "Organ" },
  { id: "piano", role: "piano", singular: "Piano" },
  { id: "talking", role: "talking", singular: "Talking drum" },
  { id: "kit", role: "kit", singular: "Drum kit" },
  { id: "perc", role: "perc", singular: "Percussion" },
  { id: "bass", role: "bass", singular: "Bass guitar" },
  { id: "guitar", role: "guitar", singular: "Guitar" },
  { id: "violin", role: "violin", singular: "Violin" },
  { id: "horns", role: "horns", singular: "Sax / trumpet" },
];

export function channelsFromSetup(setup: SetupRecord): ChannelLabel[] {
  const out: ChannelLabel[] = [];
  for (const item of ORDER) {
    const count = setup.counts[item.id] ?? 0;
    for (let i = 0; i < count; i++) {
      const numbered = count > 1 ? `${item.singular} ${i + 1}` : item.singular;
      out.push({ n: out.length + 1, role: item.role, name: numbered });
    }
  }
  for (const extra of setup.extras) {
    for (let i = 0; i < extra.count; i++) out.push({ n: out.length + 1, role: "other", name: extra.count > 1 ? `${extra.name} ${i + 1}` : extra.name });
  }
  return out;
}

function defaultName(role: string, count: number, position: number): string | null {
  const item = ORDER.find((o) => o.role === role);
  if (!item) return null;
  return count > 1 ? `${item.singular} ${position + 1}` : item.singular;
}

/**
 * Bring a saved channel list in line with changed counts without losing renames. A channel
 * keeps a name the volunteer typed if the same role is still there at the same place among
 * its kind; a name that was only the automatic one follows the new counts.
 */
export function reconcileChannels(existing: ChannelLabel[], setup: SetupRecord): ChannelLabel[] {
  const wanted = channelsFromSetup(setup);
  const oldByRole = new Map<string, ChannelLabel[]>();
  for (const e of existing) oldByRole.set(e.role, [...(oldByRole.get(e.role) ?? []), e]);
  const seen = new Map<string, number>();
  return wanted.map((w, i) => {
    const position = seen.get(w.role) ?? 0;
    seen.set(w.role, position + 1);
    const olds = oldByRole.get(w.role) ?? [];
    const old = olds[position];
    const automatic = old === undefined ? null : defaultName(w.role, olds.length, position);
    const renamed = old !== undefined && automatic !== null && old.name !== automatic;
    return { n: i + 1, role: w.role, name: renamed && old ? old.name : w.name };
  });
}

export function defaultMixer(setup: SetupRecord, now = Date.now()): MixerRecord {
  return {
    brand: "Behringer",
    model: "XR18",
    genericKind: "analog",
    profileId: "behringer-xr18",
    gear: { geq: false, subAux: (setup.counts["subs"] ?? 0) > 0, comp: false },
    channels: channelsFromSetup(setup),
    updatedAt: now,
  };
}

export function profileFor(record: Pick<MixerRecord, "brand" | "model" | "genericKind">): MixerProfile {
  return resolveProfile(record.brand, record.model, record.genericKind);
}

export const MIXER_KEY = "mixer";
export const BRAND_CHOICES = brands();

export function sanitiseMixer(value: unknown, setup: SetupRecord): MixerRecord {
  const base = defaultMixer(setup);
  if (typeof value !== "object" || value === null) return base;
  const v = value as Partial<MixerRecord>;
  const brand = typeof v.brand === "string" && BRAND_CHOICES.includes(v.brand) ? v.brand : base.brand;
  const merged: MixerRecord = {
    brand,
    model: typeof v.model === "string" ? v.model.slice(0, 40) : base.model,
    genericKind: v.genericKind === "digital" ? "digital" : "analog",
    profileId: "",
    gear: { geq: v.gear?.geq === true, subAux: v.gear?.subAux === true, comp: v.gear?.comp === true },
    channels: Array.isArray(v.channels)
      ? v.channels.filter((c) => c && typeof c.name === "string" && typeof c.role === "string").map((c, i) => ({ n: i + 1, role: c.role, name: c.name.slice(0, 30) }))
      : base.channels,
    updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : base.updatedAt,
  };
  merged.profileId = profileFor(merged).id;
  return merged;
}
