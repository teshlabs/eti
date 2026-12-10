import { ACTIONS, CONTROLS, PROBLEMS } from "@eti/knowledge";
import type { BrainRequest } from "./request";
import type { ModelRecommendation } from "./ground";

/** The strict shape the model must answer in. It is also checked again on the way back in. */
export const RECOMMEND_TOOL = {
  name: "recommend",
  description: "Rank what to tell the volunteer to change, using only the problems and fixes you were given.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["recommendations"],
    properties: {
      recommendations: {
        type: "array",
        maxItems: 3,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["problem", "control", "action", "reason"],
          properties: {
            problem: { type: "string", description: "The id of one of the active problems." },
            control: { type: "string", enum: [...CONTROLS] },
            action: { type: "string", enum: [...ACTIONS] },
            channelRole: { type: ["string", "null"] },
            freqHz: { type: ["number", "null"] },
            amountDb: { type: ["number", "null"], description: "Never more than the fix's own amount." },
            reason: { type: "string", maxLength: 160, description: "One plain sentence for a volunteer. No jargon." },
          },
        },
      },
      summary: { type: "string", maxLength: 200 },
    },
  },
} as const;

const SYSTEM = `You help a volunteer sound operator in a church, through an app that listens to the room from the seats.
You are given what the app has measured and the problems it is holding, each with the fixes the app's own knowledge bank allows.
Rank the fixes in the order to try them, at most three, and say why in one plain sentence a volunteer understands.
Rules:
- Use only the active problems and only the fixes listed under them. Never invent a problem, a control or an action.
- Feedback comes before everything else. While a tone is ringing or building, never raise anything.
- One change at a time: put the single best first.
- If a fix was already tried and the result was no-change or worse, prefer a different fix for that problem.
- Amounts are small. Never ask for more than the fix lists.
- If nothing needs doing, return an empty list.
- No jargon on the volunteer's screen: say "turn down", not "attenuate".
Answer only by calling the recommend tool.`;

/** What the model is shown: the situation and, for each active problem, the fixes it may choose from. */
export function userContent(request: BrainRequest): string {
  const options = request.active.map((a) => {
    const problem = PROBLEMS.find((p) => p.id === a.problem);
    return {
      problem: a.problem,
      severity: a.severity,
      name: problem?.name,
      causes: problem?.causes.map((c) => ({ id: c.id, label: c.label, fixes: (problem.fixes[c.id] ?? []).map((f) => ({ control: f.control, action: f.action, channelRole: f.channel_of, freqHz: f.freq_hz, amountDb: f.amount_db })) })),
    };
  });
  return JSON.stringify({
    kind: request.kind,
    moment: request.moment,
    confidence: request.confidence,
    mixer: { profileId: request.mixer.profileId, gear: request.mixer.gear, channelRoles: request.mixer.channels.map((c) => c.role) },
    flags: Object.entries(request.flags).filter(([, v]) => v).map(([k]) => k),
    metrics: request.metrics,
    instruments: request.instruments,
    active: options,
    alreadyTried: request.recent,
  });
}

export interface ModelCall {
  model: string;
  apiKey: string;
  request: BrainRequest;
  timeoutMs: number;
}

export type ModelRunner = (call: ModelCall) => Promise<unknown>;

/** Calls the Anthropic Messages API and returns the tool call's input, unchecked. */
export const callAnthropic: ModelRunner = async ({ model, apiKey, request, timeoutMs }) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: controller.signal,
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model,
        max_tokens: 700,
        // The rules never change between calls, so they are cached and only the situation is new.
        system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
        tools: [RECOMMEND_TOOL],
        tool_choice: { type: "tool", name: RECOMMEND_TOOL.name },
        messages: [{ role: "user", content: userContent(request) }],
      }),
    });
    if (!response.ok) throw new Error(`The model service answered ${response.status}`);
    const body = (await response.json()) as { content?: Array<{ type: string; name?: string; input?: unknown }> };
    const call = body.content?.find((c) => c.type === "tool_use" && c.name === RECOMMEND_TOOL.name);
    if (!call) throw new Error("The model did not call the recommend tool");
    return call.input;
  } finally {
    clearTimeout(timer);
  }
};

/** Strict check of what came back. Anything off shape is refused whole, not repaired. */
export function parseModelOutput(raw: unknown): { ok: true; recommendations: ModelRecommendation[]; summary: string | null } | { ok: false; error: string } {
  if (typeof raw !== "object" || raw === null) return { ok: false, error: "Not an object" };
  const o = raw as Record<string, unknown>;
  for (const key of Object.keys(o)) if (key !== "recommendations" && key !== "summary") return { ok: false, error: `Unexpected field ${key}` };
  if (!Array.isArray(o["recommendations"]) || o["recommendations"].length > 3) return { ok: false, error: "recommendations must be a list of at most 3" };
  const out: ModelRecommendation[] = [];
  for (const r of o["recommendations"]) {
    if (typeof r !== "object" || r === null) return { ok: false, error: "A recommendation is not an object" };
    const x = r as Record<string, unknown>;
    if (typeof x["problem"] !== "string" || typeof x["control"] !== "string" || typeof x["action"] !== "string") return { ok: false, error: "A recommendation lacks problem, control or action" };
    if (!(CONTROLS as readonly string[]).includes(x["control"]) || !(ACTIONS as readonly string[]).includes(x["action"])) return { ok: false, error: "A recommendation names a control or action that does not exist" };
    const num = (v: unknown): number | null | undefined => (v === null || v === undefined ? (v as null | undefined) : typeof v === "number" && Number.isFinite(v) ? v : undefined);
    if (x["amountDb"] !== undefined && x["amountDb"] !== null && num(x["amountDb"]) === undefined) return { ok: false, error: "amountDb is not a number" };
    if (x["freqHz"] !== undefined && x["freqHz"] !== null && num(x["freqHz"]) === undefined) return { ok: false, error: "freqHz is not a number" };
    out.push({
      problem: x["problem"],
      control: x["control"],
      action: x["action"],
      channelRole: typeof x["channelRole"] === "string" ? x["channelRole"] : null,
      freqHz: num(x["freqHz"]) ?? null,
      amountDb: num(x["amountDb"]) ?? null,
      reason: typeof x["reason"] === "string" ? x["reason"] : null,
    });
  }
  return { ok: true, recommendations: out, summary: typeof o["summary"] === "string" ? o["summary"] : null };
}
