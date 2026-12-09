import { PROBLEMS, matchProblem, severityOf, type Situation } from "@eti/knowledge";
import type { EvalSituation, Outcome } from "./eval";

/**
 * Scores the reasoner Worker with the same situations as the offline engine, so a prompt or model
 * change is judged by the same answers. Needs the Worker's address; the key stays in the Worker.
 */

type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export function brainRequestFor(s: EvalSituation, deviceId: string): Record<string, unknown> {
  const situation: Situation = { metrics: s.metrics, flags: s.flags, moment: s.moment, instruments: s.instruments };
  // Same test the engine's decision layer applies before it raises a problem.
  const active = PROBLEMS.filter((p) => {
    const m = matchProblem(p, situation);
    return p.measurable && m.holds && m.persistsSeconds <= s.seconds && s.confidence >= p.detect.confidence_min;
  }).map((p) => ({ problem: p.id, severity: severityOf(p, situation) }));
  return {
    deviceId,
    kind: "live",
    moment: s.moment,
    confidence: s.confidence,
    metrics: s.metrics,
    flags: s.flags,
    instruments: s.instruments,
    active,
    mixer: { profileId: s.mixer, gear: s.gear, channels: s.channels.map((role, i) => ({ n: i + 1, role })) },
    recent: [],
  };
}

export async function askBrain(s: EvalSituation, baseUrl: string, fetcher: Fetcher, deviceId = "eval-device-0000000000", appCheckToken = "eval-token"): Promise<Outcome> {
  const res = await fetcher(`${baseUrl.replace(/\/$/, "")}/advise`, { method: "POST", headers: { "content-type": "application/json", "x-eti-app-check": appCheckToken }, body: JSON.stringify(brainRequestFor(s, deviceId)) });
  // A refusal or a failure is "no advice", which is what the app would show.
  if (!res.ok) return { id: s.id, answer: null, shown: [], unsafe: [] };
  const body = (await res.json()) as { recommendations?: Array<{ problem: string; control: string; action: string; amountDb: number | null; instruction: string }> };
  const first = body.recommendations?.[0];
  return { id: s.id, answer: first ? { problem: first.problem, control: first.control, action: first.action, amountDb: first.amountDb, instruction: first.instruction } : null, shown: [], unsafe: [] };
}
