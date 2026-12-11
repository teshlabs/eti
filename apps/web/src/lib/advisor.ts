import { createDecider, createSituationBuilder, dominantRole, type DecisionState, type InstrumentState, type MomentState, type AnalysisFrame, type Decider } from "@eti/engine";
import type { MixContext } from "@eti/knowledge";
import { profileFor, type MixerRecord } from "./mixer-setup";
import type { RoomRecord } from "./room-store";

/**
 * Joins the engine's situation builder and decision layer to what the app knows about the church:
 * the mixer and its channels, the room from the soundcheck, the phone's calibration and the
 * hearing dose. Everything here runs on the phone; with no network it gives the same advice.
 */

export interface AdvisorInput {
  frame: AnalysisFrame;
  moment: MomentState | null;
  instruments: readonly InstrumentState[] | null;
  offsetDb: number | null;
  doseFraction: number;
  room: RoomRecord | null;
  mixer: MixerRecord;
  /** What this church calls the main speakers. */
  mainWord?: string;
}

export interface Advisor {
  /** Feed the newest frame. Readings are taken about once a second, however often frames arrive. */
  update(input: AdvisorInput): DecisionState;
  didIt(timeSeconds: number): DecisionState;
  undone(timeSeconds: number): DecisionState;
  skip(problemId: string, timeSeconds: number): DecisionState;
  state(): DecisionState;
  reset(): void;
}

export function mixContext(mixer: MixerRecord, moment: MomentState | null, instruments: readonly InstrumentState[] | null, mainWord?: string): MixContext {
  return {
    profile: profileFor(mixer),
    channels: mixer.channels,
    gear: mixer.gear,
    moment: moment?.moment ?? null,
    dominantRole: dominantRole(instruments),
    ...(mainWord ? { mainWord } : {}),
  };
}

export function createAdvisor(decider: Decider = createDecider()): Advisor {
  const builder = createSituationBuilder();
  let lastTime = -Infinity;

  return {
    update(input) {
      const t = input.frame.timeSeconds;
      // The decision layer counts in seconds; a faster feed would only make every wait shorter than it says.
      if (t - lastTime < 1) return decider.state();
      lastTime = t;
      const context = mixContext(input.mixer, input.moment, input.instruments, input.mainWord);
      const situation = builder.update({
        frame: input.frame,
        moment: input.moment?.moment ?? null,
        instruments: input.instruments,
        // The recogniser's speech rhythm is not passed on yet, so the speech-clarity rule that needs it stays quiet.
        speechModulation: null,
        offsetDb: input.offsetDb,
        doseFraction: input.doseFraction,
        room: input.room?.summary ?? null,
        mixerKind: context.profile.kind,
        gearGeq: input.mixer.gear.geq,
      });
      return decider.update({
        timeSeconds: t,
        situation,
        context,
        confidence: input.frame.guard.confidence,
        guardIssues: input.frame.guard.issues,
        // A moment a person set, or one the tracker has held long enough, is firm enough to act on.
        momentConfirmed: input.moment?.status === "confirmed" || input.moment?.status === "manual",
      });
    },
    didIt: (t) => decider.didIt(t),
    undone: (t) => decider.undone(t),
    skip: (id, t) => decider.skip(id, t),
    state: () => decider.state(),
    reset() {
      builder.reset();
      decider.reset();
      lastTime = -Infinity;
    },
  };
}
