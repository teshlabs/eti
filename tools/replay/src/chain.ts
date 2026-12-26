import RING_MODEL from "../../../packages/dsp/src/feedback/ring-model.json";
import {
  createAnalysisPipeline,
  createDecider,
  createProgramGate,
  createSituationBuilder,
  heardGroups,
  voiceHeard,
  type AnalysisFrame,
  type DecisionState,
  type InstrumentState,
  type ProgramGateState,
} from "@eti/engine";
import { getProfile } from "@eti/mixers";
import type { Moment } from "@eti/ml";

/**
 * The engine's whole path on one audio signal, the way the phone runs it: pipeline, program gate on
 * every 100 ms, then the situation and the decision once a second. The recogniser is scripted
 * (it runs in a browser worker), so a test says what it would hear at each second.
 */

export interface ChainOptions {
  signal: Float32Array;
  sampleRate?: number;
  /** What the moment tracker says at this time, and whether it is confirmed. */
  moment: (t: number) => { moment: Moment | null; confirmed: boolean };
  /** What the instrument tracker says at this time, or null when recognition is not running. */
  instruments: (t: number) => InstrumentState[] | null;
  offsetDb?: number;
  /** The silence level from the soundcheck, A-weighted dBFS, when there is one. It seeds the ambient floor. */
  silenceDbfs?: number;
  /**
   * False runs the engine as it was before the gate: every reading is a verdict and every channel
   * can be named. Only for the test that proves the quiet room is a real trap.
   */
  gated?: boolean;
  /** The soundcheck's saved room, so the chain knows the silence level. Not used yet; reserved for the clarity measure. */
}

export interface ChainCard {
  t: number;
  problemId: string;
  family: string;
  instruction: string;
}

export interface ChainRun {
  cards: ChainCard[];
  /** Every second: the raw A-weighted level, the gate's state and the headline. */
  seconds: Array<{ t: number; aSlowDbfs: number; gate: ProgramGateState; headline: string; bandsFinite: boolean; handling: boolean; verdictMetrics: Array<[string, number | boolean]> }>;
  final: DecisionState;
  frames: AnalysisFrame[];
}

const VERDICT_PREFIXES = ["zone.", "tone.", "lowend.", "balance.", "speech.", "band.", "sibilance.", "noise.", "level.over", "level.under", "level.swing", "level.peak"];

export function runChain(options: ChainOptions): ChainRun {
  const sr = options.sampleRate ?? 24000;
  const gated = options.gated !== false;
  const offsetDb = options.offsetDb ?? 100;
  const profile = getProfile("behringer-xr18");
  if (!profile) throw new Error("profile missing");
  const channels = ["main-voice", "backing", "keys", "snare", "bass", "electric-guitar"].map((role, i) => ({ n: i + 1, role, name: role }));
  const pipeline = createAnalysisPipeline({ sampleRate: sr, ringModel: RING_MODEL });
  const gate = createProgramGate();
  if (options.silenceDbfs !== undefined) gate.floor.seed(options.silenceDbfs);
  const builder = createSituationBuilder();
  const decider = createDecider();
  const block = Math.round(sr * 0.1);
  const run: ChainRun = { cards: [], seconds: [], final: decider.state(), frames: [] };
  const seen = new Set<string>();

  for (let start = 0; start + block <= options.signal.length; start += block) {
    pipeline.push(options.signal.subarray(start, start + block));
    const frame = pipeline.frame();
    const t = frame.timeSeconds;
    const { moment, confirmed } = options.moment(t);
    const instruments = options.instruments(t);
    const excluded = frame.guard.issues.includes("clipping") || frame.guard.issues.includes("handling");
    const state = gate.update({ timeSeconds: t, leqFramesDbfs: frame.leqFramesDbfs, excluded, moment, momentConfirmed: confirmed, instruments });
    if (Math.floor(t) === Math.floor(t - 0.1)) continue;
    const situation = builder.update({
      frame,
      moment,
      instruments,
      speechModulation: null,
      offsetDb,
      doseFraction: 0,
      room: null,
      mixerKind: profile.kind,
      gearGeq: true,
      programPresent: gated ? state.programPresent : true,
    });
    const heard = gated ? heardGroups(instruments) : undefined;
    const voice = gated ? voiceHeard(instruments) : undefined;
    const handling = gated && situation.flags["guard.handling_thumps"] === true;
    const issues = handling ? [...new Set([...frame.guard.issues, "handling" as const])] : frame.guard.issues;
    const decision = decider.update({
      timeSeconds: t,
      situation,
      context: { profile, channels, gear: { geq: true, subAux: true, comp: false }, stageMonitors: 2, moment, ...(heard ? { heard } : {}), ...(voice !== undefined ? { voiceHeard: voice } : {}) },
      confidence: handling ? Math.min(0.2, frame.guard.confidence) : frame.guard.confidence,
      guardIssues: issues,
      momentConfirmed: confirmed,
    });
    for (const c of decision.cards) {
      if (c.state !== "todo") continue;
      const key = `${c.problemId}|${c.advice.instruction}`;
      if (seen.has(key)) continue;
      seen.add(key);
      run.cards.push({ t, problemId: c.problemId, family: c.problemId.includes("feedback") ? "feedback" : "other", instruction: c.advice.instruction });
    }
    const verdictMetrics: Array<[string, number | boolean]> = [];
    for (const [k, v] of Object.entries(situation.metrics)) if (typeof v === "number" && VERDICT_PREFIXES.some((p) => k.startsWith(p))) verdictMetrics.push([k, v]);
    for (const [k, v] of Object.entries(situation.flags)) if (v === true && k.startsWith("level.too_")) verdictMetrics.push([k, v]);
    run.seconds.push({ t, aSlowDbfs: frame.level.aSlowDbfs, gate: state, headline: decision.headline, bandsFinite: frame.bands.levelsDb.every((v) => Number.isFinite(v)), handling, verdictMetrics });
    run.frames.push(frame);
    run.final = decision;
  }
  return run;
}
