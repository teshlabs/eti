import type { RoomSummary } from "./room";

/**
 * The long-run note: when the same kind of problem keeps coming back Sunday after Sunday and the
 * room check says the hall itself causes it, the desk has done what it can and the room needs
 * treating. It is deliberately quiet and rare. Mixing advice stays the main job; this note only
 * appears after several services agree, so one bad Sunday never blames the building.
 */

/** What one past service contributes: how long each problem was held, and where feedback rang. */
export interface ServiceProblems {
  durationSeconds: number;
  problemSeconds: Record<string, number>;
  rings: Array<{ hz: number | null }>;
}

export type RoomLimitKind = "echo" | "bass" | "ring";

export interface RoomLimitAdvice {
  kind: RoomLimitKind;
  /** Services, out of `looked`, where the problem showed. */
  seen: number;
  looked: number;
  sentence: string;
}

/** Only the most recent services count, so a room that was treated stops being blamed within a few weeks. */
export const ROOM_LIMIT_WINDOW = 6;
/** Three services is the fewest that reads as a pattern rather than a bad day. */
export const ROOM_LIMIT_MIN_SERVICES = 3;
/** Echo in the speech range past this, in seconds, is more than a mix can hide; churches built for speech aim nearer 1 s. */
export const ECHO_LIMIT_SECONDS = 1.6;
/** Below this the room is not the reason words blur, so the note would send them to the wrong fix. */
const ECHO_NOT_ROOM_SECONDS = 1.2;
/** A bass build-up this far above its neighbours is a room mode that EQ can only partly tame. */
const BASS_MODE_DB = 6;
/** Two rings within this ratio (about a third of an octave) are the same band. */
const SAME_BAND_RATIO = 2 ** (1 / 3);

const ECHO_PROBLEMS = ["too-much-echo-for-speech", "pastor-speech-unclear", "choir-unclear", "room-ringing-after-notes"];
/** These name the room as the cause on their own, so they count even when no room check was done. */
const ECHO_ROOM_NAMED = ["too-much-echo-for-speech", "room-ringing-after-notes"];
const BASS_PROBLEMS = ["boomy-room-mode", "lowmid-buildup", "sub-too-heavy", "kick-bass-fight"];

/** A problem counts for a service when it was held a minute or more, or for a tenth of the service. */
function held(service: ServiceProblems, ids: string[]): boolean {
  const seconds = ids.reduce((sum, id) => sum + (service.problemSeconds[id] ?? 0), 0);
  return seconds >= 60 || seconds / Math.max(1, service.durationSeconds) >= 0.1;
}

/** Echo across the octaves that carry speech (500 Hz to 2 kHz); the single figure when the octaves were not kept. */
export function speechEcho(room: RoomSummary): number | null {
  const speech = (room.rt60ByOctave ?? []).filter((o) => o.centreHz >= 500 && o.centreHz <= 2000 && o.rt60Seconds !== null).map((o) => o.rt60Seconds as number);
  if (speech.length > 0) return speech.reduce((a, b) => a + b, 0) / speech.length;
  return room.rt60Seconds;
}

const hzWord = (hz: number): string => (hz >= 1000 ? `${(hz / 1000).toFixed(1).replace(/\.0$/, "")} kHz` : `${Math.round(hz)} Hz`);
const seconds = (s: number): string => `${s.toFixed(1)} s`;
const sameBand = (a: number, b: number): boolean => Math.max(a, b) / Math.min(a, b) <= SAME_BAND_RATIO;

function echoAdvice(room: RoomSummary | null, recent: ServiceProblems[]): RoomLimitAdvice | null {
  const echo = room?.reliable ? speechEcho(room) : null;
  if (echo !== null && echo < ECHO_NOT_ROOM_SECONDS) return null;
  const measuredLong = echo !== null && echo >= ECHO_LIMIT_SECONDS;
  // Without a long measured echo, only problems that already name the room are evidence; an unclear pastor alone may be the mic.
  const ids = measuredLong ? ECHO_PROBLEMS : ECHO_ROOM_NAMED;
  const seen = recent.filter((s) => held(s, ids)).length;
  if (seen < ROOM_LIMIT_MIN_SERVICES) return null;
  const because = measuredLong
    ? `and the room check measured about ${seconds(echo)} of echo where speech sits.`
    : "and each time it came from the room's echo rather than the desk.";
  return {
    kind: "echo",
    seen,
    looked: recent.length,
    sentence: `Words have been hard to follow in ${seen} of the last ${recent.length} services, ${because} The desk can only do so much in a room this live. Soft panels on the back wall, curtains or carpet would shorten the echo. Until then, keep the band lower so the voices sit on top.`,
  };
}

function bassAdvice(room: RoomSummary | null, recent: ServiceProblems[]): RoomLimitAdvice | null {
  const mode = room?.reliable ? room.bassBuildUp : null;
  // A boom that is not in the room check is more likely the sub level or a player, which the live advice handles.
  if (!mode || mode.aboveNeighboursDb < BASS_MODE_DB) return null;
  const seen = recent.filter((s) => held(s, BASS_PROBLEMS)).length;
  if (seen < ROOM_LIMIT_MIN_SERVICES) return null;
  return {
    kind: "bass",
    seen,
    looked: recent.length,
    sentence: `The low end has been heavy or muddy in ${seen} of the last ${recent.length} services, and the room check found the hall itself builds up near ${hzWord(mode.hz)}. EQ can trim it but not remove it. Moving the subwoofer away from a corner or wall, or bass traps in the corners, would fix it at the source.`,
  };
}

function ringAdvice(room: RoomSummary | null, recent: ServiceProblems[]): RoomLimitAdvice | null {
  const risks = room?.reliable ? room.ringRisks : [];
  let best: { hz: number; seen: number } | null = null;
  for (const risk of risks) {
    const seen = recent.filter((s) => s.rings.some((r) => r.hz !== null && sameBand(r.hz, risk.hz))).length;
    if (seen >= ROOM_LIMIT_MIN_SERVICES && (!best || seen > best.seen)) best = { hz: risk.hz, seen };
  }
  if (!best) return null;
  return {
    kind: "ring",
    seen: best.seen,
    looked: recent.length,
    sentence: `Feedback has rung near ${hzWord(best.hz)} in ${best.seen} of the last ${recent.length} services, the same band the room check found the hall throws back. Cutting it on the mic helps each Sunday. A soft panel on the hard wall facing the stage, or moving the monitor, would stop it coming back.`,
  };
}

/**
 * At most one note, newest services first in `services`. Echo comes before bass and bass before
 * rings when two qualify with the same count, because blurred words cost a congregation most.
 */
export function roomLimitAdvice(room: RoomSummary | null, services: ServiceProblems[]): RoomLimitAdvice | null {
  const recent = services.slice(0, ROOM_LIMIT_WINDOW);
  if (recent.length < ROOM_LIMIT_MIN_SERVICES) return null;
  const found = [echoAdvice(room, recent), bassAdvice(room, recent), ringAdvice(room, recent)].filter((a): a is RoomLimitAdvice => a !== null);
  return found.sort((a, b) => b.seen - a.seen)[0] ?? null;
}
