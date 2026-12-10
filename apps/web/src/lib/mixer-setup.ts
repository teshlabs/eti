import { canonicalRole } from "@eti/knowledge";
import { brands, resolveProfile, type MixerProfile } from "@eti/mixers";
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

export function defaultMixer(inputs: InputsRecord, now = Date.now()): MixerRecord {
  return {
    brand: "Behringer",
    model: "XR18",
    genericKind: "analog",
    profileId: "behringer-xr18",
    gear: { geq: false, subAux: (inputs.counts["subwoofers"] ?? 0) > 0, comp: false },
    channels: channelsFromInputs(inputs),
    updatedAt: now,
  };
}

export function profileFor(record: Pick<MixerRecord, "brand" | "model" | "genericKind">): MixerProfile {
  return resolveProfile(record.brand, record.model, record.genericKind);
}

export const MIXER_KEY = "mixer";
export const BRAND_CHOICES = brands();

export function sanitiseMixer(value: unknown, inputs: InputsRecord): MixerRecord {
  const base = defaultMixer(inputs);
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
      ? v.channels.filter((c) => c && typeof c.name === "string" && typeof c.role === "string").map((c, i) => ({ n: i + 1, role: canonicalRole(c.role), name: c.name.slice(0, 30), ...(c.connection === "di" || c.connection === "miked" ? { connection: c.connection } : {}) }))
      : base.channels,
    updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : base.updatedAt,
  };
  merged.profileId = profileFor(merged).id;
  return merged;
}
