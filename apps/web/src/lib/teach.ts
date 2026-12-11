import type { BalanceGroup } from "@eti/engine";
import { BALANCE_GROUPS } from "@eti/engine";
import { balanceGroupOf } from "./advisor";
import type { MixerRecord } from "./mixer-setup";

/**
 * The steps of "Teach Etí your band": a few seconds of the room with nothing playing, then the main
 * voice and each part of the band played alone, heard from the seats. Pure, so the order and the
 * words can be tested without a microphone.
 */

export interface TeachStep {
  /** "silence" for the room alone, otherwise the group being taught. */
  id: "silence" | BalanceGroup;
  title: string;
  /** What to ask the volunteer to do, in plain words. */
  ask: string;
  seconds: number;
  /** Optional steps can be skipped; Etí then says Not sure for that part. */
  optional: boolean;
}

const WORD: Record<BalanceGroup, string> = {
  "main-voice": "the main voice",
  backing: "the backing voices",
  choir: "the choir",
  keys: "the keys",
  organ: "the organ",
  kit: "the drums",
  bass: "the bass",
  guitar: "the guitar",
  violin: "the violin",
  horns: "the horns",
  perc: "the percussion",
  talking: "the talking drum",
};

export const SILENCE_SECONDS = 3;
export const TEACH_SECONDS = 8;

/** The parts this church has, in the order they are taught: the main voice first because everything is measured against it. */
export function teachSteps(mixer: MixerRecord): TeachStep[] {
  const have = new Set<BalanceGroup>(["main-voice"]);
  for (const channel of mixer.channels) {
    const group = balanceGroupOf(channel.role);
    if (group !== null) have.add(group);
  }
  const steps: TeachStep[] = [
    { id: "silence", title: "The quiet room", ask: "Nobody plays or talks. Stay still for a few seconds.", seconds: SILENCE_SECONDS, optional: false },
  ];
  for (const group of BALANCE_GROUPS) {
    if (!have.has(group)) continue;
    steps.push({
      id: group,
      title: `Teach ${WORD[group]}`,
      ask: `Ask for ${WORD[group]} alone, at the level they play in a service. Hold the phone in the seats.`,
      seconds: TEACH_SECONDS,
      optional: group !== "main-voice",
    });
  }
  return steps;
}
