/**
 * The reasoner. The app works completely without it; this only adds a second opinion when there is
 * a network. It holds the Claude API key as the ANTHROPIC_API_KEY Worker secret, never in the app
 * or the repository. It receives a compact situation report, never audio and never a typed name.
 *
 * Everything the model says is checked against the problem bank and the church's real mixer before
 * it is passed on (ground.ts). Models are named in wrangler.jsonc, so changing one is a config change.
 */
import { spend, readCaps, type KvLike } from "./caps";
import { cleanNote, ground } from "./ground";
import type { Dropped, GroundedRecommendation } from "./ground";
import { callAnthropic, parseModelOutput, type ModelRunner } from "./model";
import { MAX_BODY_BYTES, parseRequest } from "./request";

/** The shape of Cloudflare's Workers Rate Limiting binding. */
export interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  /** Per-address limit, a rate limiting binding in wrangler.jsonc. Without it the Worker refuses to run. */
  IP_LIMIT?: RateLimiter | undefined;
  /** The Cloudflare Turnstile secret, set as a Worker secret. Without it the Worker refuses to run. */
  TURNSTILE_SECRET?: string | undefined;
  ANTHROPIC_API_KEY?: string | undefined;
  USAGE?: KvLike | undefined;
  /** Model for short live answers. Set in wrangler.jsonc. */
  MODEL_LIVE?: string | undefined;
  /** Model for after-service reports. Set in wrangler.jsonc. */
  MODEL_REPORT?: string | undefined;
  DEVICE_DAILY_CAP?: string | undefined;
  DEVICE_MONTHLY_CAP?: string | undefined;
  MONTHLY_CAP?: string | undefined;
  /** Comma-separated origins allowed to call from a browser. */
  ALLOWED_ORIGINS?: string | undefined;
}

export interface Deps {
  runModel: ModelRunner;
  now: () => Date;
  /** Checks the app-check token the app sends. True only for a token Cloudflare accepts. */
  verifyAppCheck?: (token: string, secret: string, ip: string | null) => Promise<boolean>;
}

/** Header the app sends its app-check token in. */
export const APP_CHECK_HEADER = "x-eti-app-check";

/**
 * Asks Cloudflare Turnstile whether a token came from a real, freshly passed challenge on a site
 * registered for this app. A token works once, so one captured from the app cannot be replayed.
 */
export async function verifyTurnstile(token: string, secret: string, ip: string | null): Promise<boolean> {
  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip) form.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    if (!res.ok) return false;
    return ((await res.json()) as { success?: unknown }).success === true;
  } catch {
    // If Cloudflare cannot be reached nothing is let through: the app falls back to its own advice.
    return false;
  }
}

export interface BrainResponse {
  recommendations: GroundedRecommendation[];
  summary: string | null;
  dropped: Dropped[];
  model: string | null;
}

const defaults: Deps = { runModel: callAnthropic, now: () => new Date() };

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("origin");
  const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) return { "access-control-allow-origin": origin, vary: "origin", "access-control-allow-headers": `content-type, ${APP_CHECK_HEADER}`, "access-control-allow-methods": "POST, GET, OPTIONS" };
  return {};
}

export async function handle(request: Request, env: Env, deps: Deps = defaults): Promise<Response> {
  const cors = corsHeaders(request, env);
  const reply = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...cors } });
  const url = new URL(request.url);

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (url.pathname === "/health" && request.method === "GET") return reply({ ok: true, configured: Boolean(env.ANTHROPIC_API_KEY && env.USAGE) });
  if (url.pathname !== "/advise") return reply({ error: "not-found" }, 404);
  if (request.method !== "POST") return reply({ error: "method-not-allowed" }, 405);

  // The gates below run before anything is read or paid for. Each refuses rather than runs open
  // when it is not set up, the same as the key and counter further down.
  if (!env.IP_LIMIT || !env.TURNSTILE_SECRET) return reply({ error: "not-configured" }, 503);
  const ip = request.headers.get("cf-connecting-ip");
  // A call with no address cannot be counted, so it shares one bucket: a flood of them is limited too.
  if (!(await env.IP_LIMIT.limit({ key: ip ?? "unknown" })).success) return reply({ error: "rate-limit" }, 429);
  const token = request.headers.get(APP_CHECK_HEADER);
  if (!token) return reply({ error: "app-check-required" }, 401);
  if (!(await (deps.verifyAppCheck ?? verifyTurnstile)(token, env.TURNSTILE_SECRET, ip))) return reply({ error: "app-check-failed" }, 403);

  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return reply({ error: "too-large" }, 413);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return reply({ error: "invalid", message: "The body is not JSON." }, 400);
  }
  const parsed = parseRequest(raw);
  if (!parsed.ok) return reply({ error: "invalid", message: parsed.error }, 400);
  const req = parsed.value;

  // Nothing to reason about, or a listening nobody should trust: answer without spending anything.
  if (req.active.length === 0 || req.confidence < 0.5) return reply({ recommendations: [], summary: null, dropped: [], model: null } satisfies BrainResponse);

  // Without a key or a counter the Worker refuses rather than run unmetered. The app then uses its own advice.
  if (!env.ANTHROPIC_API_KEY || !env.USAGE) return reply({ error: "not-configured" }, 503);
  const model = req.kind === "report" ? env.MODEL_REPORT : env.MODEL_LIVE;
  if (!model) return reply({ error: "not-configured" }, 503);

  const verdict = await spend(env.USAGE, req.deviceId, readCaps(env), deps.now());
  if (!verdict.ok) return reply({ error: "cap", which: verdict.which }, 429);

  let output: ReturnType<typeof parseModelOutput>;
  try {
    output = parseModelOutput(await deps.runModel({ model, apiKey: env.ANTHROPIC_API_KEY, request: req, timeoutMs: req.kind === "report" ? 25000 : 8000 }));
  } catch {
    return reply({ error: "model-unavailable" }, 502);
  }
  if (!output.ok) return reply({ error: "model-invalid", message: output.error }, 502);

  const { accepted, dropped } = ground(req, output.recommendations);
  return reply({ recommendations: accepted, summary: cleanNote(output.summary), dropped, model } satisfies BrainResponse);
}

export default {
  fetch: (request: Request, env: Env): Promise<Response> => handle(request, env),
};
