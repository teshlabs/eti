import { describe, expect, it } from "vitest";
import { createDecider, createSituationBuilder, type AnalysisFrame, type DecisionState } from "@eti/engine";
import { getProfile } from "@eti/mixers";
import type { MixContext } from "@eti/knowledge";
import { MOMENTS, type Moment } from "@eti/ml";
import { answerFor, tilesFor } from "./answer";

/**
 * The answer at the top and the How loud tile come from the same decision layer, but through two
 * code paths. A volunteer who reads "Too quiet" on a tile and "Turn the main down" in the answer
 * has been told two opposite things, so this runs both across every moment, a sweep of levels, a
 * boomy room and a ring, and fails if they ever point opposite ways.
 */

const OFFSET = 100;
const centres = Array.from({ length: 25 }, (_, i) => Math.round(50 * Math.pow(2, i / 3)));
const flatBands = (boomDb: number): number[] =>
  centres.map((fc) => -30 + (fc < 160 ? 3 + boomDb : fc < 400 ? 2 : fc < 1000 ? 0 : fc < 5000 ? -2 : -8));

function frameAt(t: number, splA: number, boomDb: number, ringing: boolean): AnalysisFrame {
  const dbfs = splA - OFFSET;
  return {
    timeSeconds: t,
    guard: { confidence: 0.9, issues: [], levelDbfs: dbfs },
    loudness: { momentaryLufs: -20, shortTermLufs: -20 },
    level: { zSlowDbfs: dbfs, aSlowDbfs: dbfs, cSlowDbfs: dbfs + 2 },
    leqFramesDbfs: [],
    leqA: { leq1: dbfs, leq10: dbfs, leq60: dbfs, coveredSeconds: 60 },
    bands: { centres, levelsDb: flatBands(boomDb) },
    lowEnd: { subDb: -40, sustainedDb: -45, peakDb: -35, punchDb: 8, kickCount: 0, coveredSeconds: 3 },
    sibilance: { sibilanceDb: -50, voiceDb: -40, ratioDb: -10 },
    feedback: ringing ? { timeSeconds: t, status: "ringing", tones: [{ frequency: 2500, growthDbPerSecond: 12, levelDb: -20 }] } : { timeSeconds: t, status: "clear", tones: [] },
  } as unknown as AnalysisFrame;
}

function play(moment: Moment, splA: number, boomDb: number, ringing: boolean): { answer: ReturnType<typeof answerFor>; loud: string; decision: DecisionState } {
  const profile = getProfile("behringer-xr18");
  if (!profile) throw new Error("profile missing");
  const context: MixContext = { profile, channels: [{ n: 1, role: "main-voice", name: "Main voice" }, { n: 2, role: "keys", name: "Keys" }], gear: { geq: true, subAux: true, comp: false }, stageMonitors: 2, moment };
  const decider = createDecider();
  const builder = createSituationBuilder();
  let decision = decider.state();
  let frame = frameAt(0, splA, boomDb, ringing);
  for (let t = 1; t <= 20; t++) {
    frame = frameAt(t, splA, boomDb, ringing);
    const situation = builder.update({ frame, moment, instruments: null, speechModulation: null, offsetDb: OFFSET, doseFraction: 0, room: null, mixerKind: "digital", gearGeq: true, programPresent: true });
    decision = decider.update({ timeSeconds: t, situation, context, confidence: 0.9, momentConfirmed: true });
  }
  const level = splA;
  const answer = answerFor({ frame, decision, level, moment });
  const tiles = tilesFor({ frame, decision, level, moment, boom: null, toleranceDb: 4 });
  return { answer, loud: tiles.find((t) => t.id === "loud")?.word ?? "", decision };
}

const RAISES = /\b(turn up|raise|louder|bring up)\b/i;
const LOWERS = /\b(turn down|reduce|lower|quieter)\b/i;

describe("the answer and the How loud tile", () => {
  it("never point opposite ways, over every moment, level, boomy room and ring", () => {
    for (const moment of MOMENTS) {
      for (let spl = 55; spl <= 105; spl += 3) {
        for (const boomDb of [0, 9]) {
          for (const ringing of [false, true]) {
            const { answer, loud } = play(moment, spl, boomDb, ringing);
            const says = `${moment} at ${spl} dB, boom ${boomDb}, ring ${ringing}: "${answer.text}" against the tile "${loud}"`;
            if (answer.kind === "fix") {
              // Raising the level while the tile says Too loud, or lowering the main while it says Too quiet.
              const mainFader = answer.card?.advice.fix.control === "main.fader";
              if (mainFader && RAISES.test(answer.text)) expect(loud, says).not.toBe("Too loud");
              if (mainFader && LOWERS.test(answer.text)) expect(loud, says).not.toBe("Too quiet");
            }
            // A ring outranks everything: the answer says so and asks for nothing to be raised.
            if (ringing) {
              expect(answer.kind, says).toBe("feedback");
              expect(answer.text, says).not.toMatch(RAISES);
            }
          }
        }
      }
    }
  });

  it("with the room too quiet and boomy, fixes the low end first and the tile still says Too quiet", () => {
    const { answer, loud } = play("worship", 70, 9, false);
    expect(loud).toBe("Too quiet");
    expect(answer.card?.problemId).toBe("low-end-too-heavy");
    expect(answer.text).not.toMatch(RAISES);
  });
});
