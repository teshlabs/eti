import bricolage from "./assets/bricolage-grotesque-latin-wght-normal.woff2";
import geist from "./assets/geist-mono-latin-wght-normal.woff2";
import ogReview from "./assets/og-review.png";
import ogTester from "./assets/og-tester.png";
import inboxHtml from "./pages/inbox.html";
import { launchCss } from "./pages/launch-css";
import reviewHtml from "./pages/review.html";
import testerHtml from "./pages/tester.html";
import shotFeedback from "./assets/screens/feedback.webp";
import shotLiveFix from "./assets/screens/livefix.webp";
import shotReport from "./assets/screens/report.webp";
import shotSoundcheck from "./assets/screens/soundcheck.webp";

// Real app screens, photographed from the fixtures sheet in the Light theme at twice size.
const SCREENS: Record<string, ArrayBuffer> = {
  "/l/s/livefix.webp": shotLiveFix,
  "/l/s/feedback.webp": shotFeedback,
  "/l/s/soundcheck.webp": shotSoundcheck,
  "/l/s/report.webp": shotReport,
};

/**
 * The front of eti.teshlabs.workers.dev for people who do not have Etí yet: the early-tester page,
 * the review page, the APK download and the feedback store. Everything else (the app itself, the
 * self-update manifest and bundle) is still served straight from static assets, untouched, because
 * wrangler.jsonc sends only these paths through this script.
 *
 * Storage is one Workers KV namespace (free plan, no card), so Daniel has no account or key to make.
 * R2 was tried on this account once and broke every deploy because it needs billing; KV does not.
 */

export interface KvLike {
  get(key: string, type: "text"): Promise<string | null>;
  get(key: string, type: "arrayBuffer"): Promise<ArrayBuffer | null>;
  put(key: string, value: string | ArrayBuffer, options?: { metadata?: unknown }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options: { prefix: string; limit?: number; cursor?: string }): Promise<{ keys: Array<{ name: string; metadata?: unknown }>; list_complete: boolean; cursor?: string }>;
}

export interface AiLike {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  FEEDBACK?: KvLike;
  AI?: AiLike;
  /** PBKDF2 of the inbox password: "iterations:salt:hash", base64. Not a secret on its own. */
  INBOX_PASSWORD_HASH?: string;
  /** Where the APK lives. A standing release asset, rebuilt from main. */
  APK_URL?: string;
}

interface Ctx {
  waitUntil(p: Promise<unknown>): void;
}

const DEFAULT_APK = "https://github.com/teshlabs/eti/releases/download/latest-debug/eti-debug.apk";
// A voice note of about three minutes at the browser's usual 32 to 48 kbit/s opus, with room to spare.
const MAX_AUDIO_BYTES = 2_500_000;
const MAX_TEXT = 4000;
// A tester may say several things across a few notes; this caps one review at about ten minutes of voice.
const MAX_VOICE_NOTES = 6;
const MAX_MESSAGES = 40;

const fileResponse = (body: ArrayBuffer | string, type: string, cache = "public, max-age=31536000, immutable"): Response =>
  new Response(body, { headers: { "content-type": type, "cache-control": cache } });

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** The page, with the shared style sheet inlined and every link preview pointing at this host. */
function page(html: string, origin: string): Response {
  const body = html.replaceAll("{{ORIGIN}}", origin).replace("/*{{STYLE}}*/", launchCss);
  return new Response(body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // Checked on every open, so a tester never sees an older copy of the page after a change.
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
    },
  });
}

/**
 * The APK, streamed through this host, so the tap on Download starts the download at once and the
 * tester never sees GitHub. Releases redirect to a signed storage address; fetch follows it.
 */
async function download(request: Request, env: Env): Promise<Response> {
  const upstream = await fetch(env.APK_URL ?? DEFAULT_APK, { method: request.method === "HEAD" ? "HEAD" : "GET", redirect: "follow" });
  if (!upstream.ok) return new Response("The download is not available right now. Try again in a minute.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } });
  const headers = new Headers({
    "content-type": "application/vnd.android.package-archive",
    "content-disposition": 'attachment; filename="Eti.apk"',
    "cache-control": "no-store",
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("content-length", length);
  return new Response(request.method === "HEAD" ? null : upstream.body, { status: 200, headers });
}

const toBase64 = (bytes: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}

/** "iterations:salt:hash". Workers cap PBKDF2 at 100,000 iterations. */
export async function hashPassword(password: string, iterations = 100_000): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${iterations}:${toBase64(salt)}:${toBase64(await derive(password, salt, iterations))}`;
}

export async function checkPassword(password: string, stored: string | undefined | null): Promise<boolean> {
  if (!stored || !password) return false;
  const [it, salt, hash] = stored.split(":");
  if (!it || !salt || !hash) return false;
  const got = await derive(password, fromBase64(salt), Number(it));
  const want = fromBase64(hash);
  // Compared in full every time, so the time taken says nothing about how much matched.
  let diff = got.length ^ want.length;
  for (let i = 0; i < Math.min(got.length, want.length); i++) diff |= (got[i] as number) ^ (want[i] as number);
  return diff === 0;
}

/** The password in force: one Daniel set from the inbox, else the one this build shipped with. */
async function inboxHash(env: Env): Promise<string | undefined> {
  return (await env.FEEDBACK?.get("config:password", "text")) ?? env.INBOX_PASSWORD_HASH;
}

async function authorised(request: Request, env: Env): Promise<boolean> {
  const auth = request.headers.get("authorization") ?? "";
  const password = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  return checkPassword(password, await inboxHash(env));
}

/** One line of the review chat: something the tester typed, or a voice note they recorded or attached. */
export type Message =
  | { kind: "text"; text: string }
  | { kind: "voice"; n: number; type: string; bytes: number; seconds: number | null; transcript: string | null };

export interface Feedback {
  id: string;
  at: string;
  messages: Message[];
  rating: number | null;
  mixer: string;
  /** Their name and church, as they typed it. */
  who: string;
  whatsapp: string;
  appVersion: string;
  device: string;
}

const field = (form: FormData, name: string, max = MAX_TEXT): string => {
  const v = form.get(name);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
};

/** Newest first in a plain KV list: keys sort by a countdown from a far-off time. */
const sortKey = (ms: number): string => String(9_999_999_999_999 - ms).padStart(13, "0");

export async function receive(request: Request, env: Env, ctx: Ctx, now = Date.now()): Promise<Response> {
  if (!env.FEEDBACK) return json({ error: "storage-unavailable" }, 503);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "bad-form" }, 400);
  }
  // A field no person sees. Anything that fills it is a robot; it is thanked and nothing is kept.
  if (field(form, "website")) return json({ ok: true });
  const ratingText = field(form, "rating", 2);
  const rating = /^[1-5]$/.test(ratingText) ? Number(ratingText) : null;

  // The chat arrives as an ordered list; each voice note in it points at a file field voice0, voice1...
  let raw: unknown;
  try {
    raw = JSON.parse(field(form, "messages", 200_000) || "[]");
  } catch {
    return json({ error: "bad-form" }, 400);
  }
  if (!Array.isArray(raw)) return json({ error: "bad-form" }, 400);
  const messages: Message[] = [];
  const notes: ArrayBuffer[] = [];
  for (const item of raw.slice(0, MAX_MESSAGES) as unknown[]) {
    if (!item || typeof item !== "object") continue;
    const m = item as Record<string, unknown>;
    if (m.kind === "text" && typeof m.text === "string" && m.text.trim()) {
      messages.push({ kind: "text", text: m.text.trim().slice(0, MAX_TEXT) });
    } else if (m.kind === "voice") {
      if (notes.length >= MAX_VOICE_NOTES) return json({ error: "too-many-notes" }, 413);
      const file = form.get(`voice${notes.length}`);
      if (!(file instanceof File) || file.size === 0) continue;
      if (file.size > MAX_AUDIO_BYTES) return json({ error: "audio-too-long" }, 413);
      const seconds = Number(m.seconds);
      messages.push({
        kind: "voice",
        n: notes.length,
        type: (file.type || "audio/webm").slice(0, 60),
        bytes: file.size,
        seconds: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 10) / 10 : null,
        transcript: null,
      });
      notes.push(await file.arrayBuffer());
    }
  }
  if (!messages.length && rating === null) return json({ error: "empty" }, 400);

  const id = `${sortKey(now)}-${crypto.randomUUID().slice(0, 8)}`;
  const entry: Feedback = {
    id,
    at: new Date(now).toISOString(),
    messages,
    rating,
    mixer: field(form, "mixer", 120),
    who: field(form, "who", 200),
    whatsapp: field(form, "whatsapp", 40),
    appVersion: field(form, "appVersion", 60),
    device: field(form, "device", 200),
  };
  for (const [n, bytes] of notes.entries()) await env.FEEDBACK.put(`audio:${id}:${n}`, bytes);
  await env.FEEDBACK.put(`fb:${id}`, JSON.stringify(entry));
  // Voice notes are written out after the tester is thanked, so they never wait on it.
  if (notes.length && env.AI) ctx.waitUntil(transcribe(env, entry, notes));
  return json({ ok: true, id });
}

async function transcribe(env: Env, entry: Feedback, notes: ArrayBuffer[]): Promise<void> {
  if (!env.AI || !env.FEEDBACK) return;
  const ai = env.AI;
  const texts = await Promise.all(notes.map((bytes) => whisper(ai, bytes)));
  if (!texts.some(Boolean)) return;
  const messages = entry.messages.map((m) => (m.kind === "voice" && texts[m.n] ? { ...m, transcript: texts[m.n] ?? null } : m));
  await env.FEEDBACK.put(`fb:${entry.id}`, JSON.stringify({ ...entry, messages }));
}

/** Workers AI's Whisper, on the account's free daily allowance. Empty when it cannot read the note. */
export async function whisper(ai: AiLike, audio: ArrayBuffer): Promise<string> {
  const attempts: Array<[string, Record<string, unknown>]> = [
    ["@cf/openai/whisper-large-v3-turbo", { audio: toBase64(new Uint8Array(audio)) }],
    ["@cf/openai/whisper", { audio: [...new Uint8Array(audio)] }],
  ];
  for (const [model, input] of attempts) {
    try {
      const out = (await ai.run(model, input)) as { text?: unknown } | null;
      if (out && typeof out.text === "string" && out.text.trim()) return out.text.trim();
    } catch {
      // The next model takes the raw bytes in another shape; one of the two reads browser opus.
    }
  }
  return "";
}

async function list(env: Env): Promise<Feedback[]> {
  const kv = env.FEEDBACK;
  if (!kv) return [];
  const out: Feedback[] = [];
  let cursor: string | undefined;
  do {
    const page = await kv.list({ prefix: "fb:", limit: 1000, ...(cursor ? { cursor } : {}) });
    const values = await Promise.all(page.keys.map((k) => kv.get(k.name, "text")));
    for (const v of values) if (v) out.push(JSON.parse(v) as Feedback);
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

async function inbox(request: Request, env: Env, url: URL): Promise<Response> {
  if (!(await authorised(request, env))) return json({ error: "password" }, 401);
  if (request.method === "GET" && url.pathname === "/api/feedback") return json({ entries: await list(env) });
  const audioMatch = /^\/api\/feedback\/audio\/([0-9a-f-]+)\/(\d)$/.exec(url.pathname);
  if (request.method === "GET" && audioMatch) {
    const [, id, n] = audioMatch;
    const bytes = await env.FEEDBACK?.get(`audio:${id}:${n}`, "arrayBuffer");
    if (!bytes) return json({ error: "not-found" }, 404);
    const meta = await env.FEEDBACK?.get(`fb:${id}`, "text");
    const note = meta ? (JSON.parse(meta) as Feedback).messages.find((m) => m.kind === "voice" && m.n === Number(n)) : undefined;
    const type = note && note.kind === "voice" ? note.type : "audio/webm";
    return new Response(bytes, { headers: { "content-type": type, "cache-control": "private, no-store" } });
  }
  const deleteMatch = /^\/api\/feedback\/([0-9a-f-]+)$/.exec(url.pathname);
  if (request.method === "DELETE" && deleteMatch && env.FEEDBACK) {
    // Tests and spam can be cleared from the inbox; the voice note goes with its review.
    const kv = env.FEEDBACK;
    const notes = await kv.list({ prefix: `audio:${deleteMatch[1]}:` });
    await Promise.all(notes.keys.map((k) => kv.delete(k.name)));
    await kv.delete(`fb:${deleteMatch[1]}`);
    return json({ ok: true });
  }
  if (request.method === "POST" && url.pathname === "/api/feedback/password") {
    const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
    const next = typeof body?.password === "string" ? body.password : "";
    if (next.length < 10) return json({ error: "too-short" }, 400);
    await env.FEEDBACK?.put("config:password", await hashPassword(next));
    return json({ ok: true });
  }
  return json({ error: "not-found" }, 404);
}

export async function handle(request: Request, env: Env, ctx: Ctx): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const origin = url.origin;
  if (request.method === "GET" || request.method === "HEAD") {
    if (path === "/tester") return page(testerHtml, origin);
    if (path === "/review") return page(reviewHtml, origin);
    if (path === "/review/inbox") {
      const r = page(inboxHtml, origin);
      r.headers.set("x-robots-tag", "noindex");
      return r;
    }
    if (path === "/download/eti.apk") return download(request, env);
    if (path === "/l/bricolage.woff2") return fileResponse(bricolage, "font/woff2");
    if (path === "/l/geist-mono.woff2") return fileResponse(geist, "font/woff2");
    // Link previews are fetched by WhatsApp's servers; a day's cache keeps them cheap and fresh enough.
    const shot = SCREENS[path];
    if (shot) return fileResponse(shot, "image/webp", "public, max-age=86400");
    if (path === "/l/og-tester.png") return fileResponse(ogTester, "image/png", "public, max-age=86400");
    if (path === "/l/og-review.png") return fileResponse(ogReview, "image/png", "public, max-age=86400");
  }
  // What a broken review store looks like from outside, without the password: which bindings exist.
  if (path === "/api/health") return json({ store: Boolean(env.FEEDBACK), writing: Boolean(env.AI) });
  if (path === "/api/feedback" && request.method === "POST") {
    try {
      return await receive(request, env, ctx);
    } catch (e) {
      // The tester sees a plain retry message; the reason is kept for the Workers log.
      console.error("review not stored", e);
      return json({ error: "not-stored", detail: e instanceof Error ? e.message.slice(0, 200) : "unknown" }, 500);
    }
  }
  if (path.startsWith("/api/feedback")) return inbox(request, env, url);
  return env.ASSETS.fetch(request);
}

export default {
  fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    return handle(request, env, ctx);
  },
};
