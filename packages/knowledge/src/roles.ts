/**
 * Roles of real inputs, from the setup catalogue (apps/web/src/lib/inputs.ts), and the groups
 * that problems talk about. A channel has a specific role such as "snare"; a problem asks for
 * "the kit channel" and any of the drum roles answers.
 */

export const ROLE_GROUPS: Readonly<Record<string, readonly string[]>> = {
  "main-voice": ["main-voice"],
  backing: ["backing"],
  choir: ["choir"],
  kit: ["kick", "snare", "hihat", "toms", "overheads", "kit"],
  talking: ["talking"],
  perc: ["congas", "djembe", "shekere", "perc"],
  keys: ["keys"],
  organ: ["organ"],
  bass: ["bass"],
  guitar: ["electric-guitar", "acoustic-guitar", "guitar"],
  violin: ["violin", "cello"],
  horns: ["trumpet", "saxophone", "trombone", "flute", "horns"],
};

/**
 * Setups and mixer maps saved before the rework used "pastor", "lead" and "piano". They still
 * open: the old names read as the roles that replaced them.
 */
export function canonicalRole(role: string): string {
  if (role === "pastor" || role === "lead") return "main-voice";
  if (role === "piano") return "keys";
  return role;
}

/** True when a channel with this role can stand for the wanted role or group. */
export function roleMatches(channelRole: string, wanted: string): boolean {
  const have = canonicalRole(channelRole);
  const group = ROLE_GROUPS[wanted];
  return group ? group.includes(have) : have === canonicalRole(wanted);
}

/** The band roles that can be told "the most prominent instrument" in a band-wide problem, most useful first. */
export const BAND_GROUPS: readonly string[] = ["keys", "organ", "guitar", "violin", "horns", "bass", "perc", "talking", "kit"];

/** Every role a channel can carry, including the old names, so a request from an older saved setup is still understood. */
export const ALL_INPUT_ROLES: readonly string[] = [...new Set([...Object.values(ROLE_GROUPS).flat(), "pastor", "lead", "piano", "laptop", "backing-tracks", "other"])];
