import type { Activity, Moment } from "@eti/ml";
import { createAmbientFloor, type AmbientFloor } from "./ambient-floor";
import type { InstrumentState } from "./instrument-tracker";

/**
 * The program gate answers one question for every layer above it: is there a service to judge?
 * Mic self-noise, a fan, breathing and handling vibration all read as "bass-heavy" or "boxy" if
 * they are judged as if they were music, so none of that is judged. A reading is a verdict only
 * while the gate is open.
 *
 * It is open when all of these hold:
 *  - the moment is confirmed (or set by a person) and is not silence or crowd;
 *  - the 3 second A-weighted level is at least 12 dB above the ambient floor;
 *  - the recogniser hears speech, singing or an instrument;
 *  - the recogniser's room check, when it ran, did not call the sound room noise or silence.
 * It opens after 2 seconds of that and closes after 5 seconds without it, so one cough does not
 * open it and one long note's decay does not close it. Everything the decision layer was timing
 * starts again when it closes.
 *
 * When the floor is not known (Etí started inside a loud service, so the room never showed a quiet stretch and no
 * soundcheck silence was saved), the level condition cannot be judged. The gate then opens on the recogniser alone:
 * speech, singing or an instrument heard with a score of at least 0.6, for 2 seconds. Without a recogniser it stays
 * closed in that case, because nothing else can say that music is playing.
 *
 * Feedback does not wait for it. A ring is loud and dangerous in an empty room too.
 */

export const OPEN_AFTER_SECONDS = 2;
export const CLOSE_AFTER_SECONDS = 5;
export const OVER_FLOOR_DB = 12;
const LEVEL_FRAMES = 30;
/** A 3 second level needs at least this many 100 ms frames behind it. */
const MIN_LEVEL_FRAMES = 10;

/** The recogniser must be at least this sure when it is the only evidence. */
export const RECOGNISER_ONLY_SCORE = 0.6;

export type GateReason = "present" | "no-floor" | "moment" | "level" | "nothing-heard" | "recogniser-only";

export interface ProgramGateInput {
  /** End of the audio of this frame, in seconds. */
  timeSeconds: number;
  /** 100 ms A-weighted Leq blocks since the last call, dBFS. */
  leqFramesDbfs: readonly number[];
  /** The frame is clipping or being handled, so it says nothing about how quiet the room is. */
  excluded: boolean;
  moment: Moment | null;
  /** The moment is confirmed, or a person chose it. */
  momentConfirmed: boolean;
  /**
   * What the recogniser hears now, or null when recognition is not running. With no recogniser the
   * third condition cannot be judged, and the moment and level conditions stand alone.
   */
  instruments: readonly InstrumentState[] | null;
  /**
   * The recogniser's room check for this moment (@eti/ml activity.ts), or null when it did not run.
   * "room-noise" and "silence" close the gate whatever the tracker still holds: the tracker keeps a
   * claim for a few seconds, and a claim the room check has ruled out must not open the gate on its
   * own, as "Keys 99%" did in a silent room on Dec 18.
   */
  heard?: Activity | null;
}

export interface ProgramGateState {
  programPresent: boolean;
  /** Why not, in the order the conditions are checked. "present" when it is open. */
  reason: GateReason;
  floorDbfs: number | null;
  level3sDbfs: number | null;
  /** The 3 second level over the floor, or null while either is unknown. */
  overFloorDb: number | null;
  /** How many times the gate has closed, so a consumer can tell it closed since it last looked. */
  closings: number;
}

export interface ProgramGate {
  update(input: ProgramGateInput): ProgramGateState;
  state(): ProgramGateState;
  readonly floor: AmbientFloor;
  reset(): void;
}

/** True when the recogniser hears speech, singing or any instrument. */
export function somethingHeard(instruments: readonly InstrumentState[] | null): boolean {
  return instruments?.some((i) => i.present === true) ?? false;
}

const energyMean = (dbs: readonly number[]): number => 10 * Math.log10(dbs.reduce((s, v) => s + Math.pow(10, v / 10), 0) / dbs.length);

export function createProgramGate(floor: AmbientFloor = createAmbientFloor()): ProgramGate {
  let recent: number[] = [];
  let present = false;
  let okSince: number | null = null;
  let notOkSince: number | null = null;
  let closings = 0;
  let last: ProgramGateState = { programPresent: false, reason: "no-floor", floorDbfs: null, level3sDbfs: null, overFloorDb: null, closings: 0 };

  return {
    floor,
    update(input) {
      floor.push(input.leqFramesDbfs, input.excluded);
      for (const db of input.leqFramesDbfs) if (Number.isFinite(db)) recent.push(db);
      if (recent.length > LEVEL_FRAMES) recent = recent.slice(recent.length - LEVEL_FRAMES);
      // A floor that is only the level of the service is not a floor: the level condition needs a real measure of quiet.
      const floorDbfs = floor.floorIsQuiet() ? floor.floorDbfs() : null;
      const level3sDbfs = recent.length >= MIN_LEVEL_FRAMES ? energyMean(recent) : null;
      const overFloorDb = floorDbfs !== null && level3sDbfs !== null ? level3sDbfs - floorDbfs : null;

      let reason: GateReason = "present";
      const nothingMusical = input.heard === "room-noise" || input.heard === "silence";
      if (nothingMusical) reason = "nothing-heard";
      else if (floorDbfs === null) {
        // Floor unknown: the recogniser alone, and only when it is confident.
        const sure = input.instruments?.some((i) => i.present === true && i.score >= RECOGNISER_ONLY_SCORE) ?? false;
        reason = sure ? "recogniser-only" : "no-floor";
      } else if (overFloorDb === null) reason = "no-floor";
      else if (!input.momentConfirmed || input.moment === null || input.moment === "silence-crowd") reason = "moment";
      else if (overFloorDb < OVER_FLOOR_DB) reason = "level";
      else if (input.instruments !== null && !somethingHeard(input.instruments)) reason = "nothing-heard";
      const ok = reason === "present" || reason === "recogniser-only";

      const t = input.timeSeconds;
      if (ok) {
        notOkSince = null;
        okSince ??= t;
        if (!present && t - okSince >= OPEN_AFTER_SECONDS) present = true;
      } else {
        okSince = null;
        notOkSince ??= t;
        if (present && t - notOkSince >= CLOSE_AFTER_SECONDS) {
          present = false;
          closings++;
        }
      }
      // While open but inside the 5 s of grace the gate stays open, and the reason says what is slipping.
      last = { programPresent: present, reason, floorDbfs, level3sDbfs, overFloorDb, closings };
      return last;
    },
    state: () => last,
    reset() {
      floor.reset();
      recent = [];
      present = false;
      okSince = null;
      notOkSince = null;
      closings = 0;
      last = { programPresent: false, reason: "no-floor", floorDbfs: null, level3sDbfs: null, overFloorDb: null, closings: 0 };
    },
  };
}
