import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPassword, handle, hashPassword, whisper, type Env, type Feedback, type KvLike } from "./index";

/** An in-memory KV with the parts the Worker uses. */
function memoryKv(): KvLike & { data: Map<string, string | ArrayBuffer> } {
  const data = new Map<string, string | ArrayBuffer>();
  return {
    data,
    get: (async (key: string, type: "text" | "arrayBuffer") => {
      const v = data.get(key);
      if (v === undefined) return null;
      if (type === "text") return typeof v === "string" ? v : new TextDecoder().decode(v);
      return typeof v === "string" ? new TextEncoder().encode(v).buffer : v;
    }) as KvLike["get"],
    async put(key, value) {
      data.set(key, value);
    },
    async delete(key) {
      data.delete(key);
    },
    async list({ prefix }) {
      const keys = [...data.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name }));
      return { keys, list_complete: true };
    },
  };
}

const assets = { fetch: async (r: Request) => new Response(`asset ${new URL(r.url).pathname}`) };
const waits: Promise<unknown>[] = [];
const ctx = { waitUntil: (p: Promise<unknown>) => void waits.push(p) };

async function env(extra: Partial<Env> = {}): Promise<Env & { FEEDBACK: ReturnType<typeof memoryKv> }> {
  return { ASSETS: assets, INBOX_PASSWORD_HASH: await hashPassword("correct horse battery", 1000), ...extra, FEEDBACK: memoryKv() };
}

afterEach(() => {
  vi.unstubAllGlobals();
  waits.length = 0;
});

describe("pages", () => {
  it("serves the tester and review pages with link previews on the host that served them", async () => {
    const e = await env();
    for (const [path, image] of [["/tester", "og-tester.png"], ["/review/", "og-review.png"]] as const) {
      const r = await handle(new Request(`https://abc-eti.teshlabs.workers.dev${path}`), e, ctx);
      expect(r.headers.get("content-type")).toContain("text/html");
      const html = await r.text();
      expect(html).toContain(`<meta property="og:image" content="https://abc-eti.teshlabs.workers.dev/l/${image}"`);
      expect(html).not.toContain("{{ORIGIN}}");
      // The shared style sheet is inlined, so a page is one request on a slow connection.
      expect(html).not.toContain("/*{{STYLE}}*/");
      // The pages wear the app's Light theme, as the README screens do.
      expect(html).toContain("--base: #f3efe7");
    }
  });

  it("keeps the inbox's lock form out of sight once the inbox opens", async () => {
    const r = await handle(new Request("https://eti.teshlabs.workers.dev/review/inbox"), await env(), ctx);
    const html = await r.text();
    // The lock form is display: grid, which beats the hidden attribute unless hidden is forced.
    expect(html).toMatch(/\.lock \{[^}]*display: grid/);
    expect(html).toContain("[hidden] { display: none !important; }");
    expect(r.headers.get("x-robots-tag")).toBe("noindex");
  });

  it("serves the link preview pictures as PNG", async () => {
    const r = await handle(new Request("https://eti.teshlabs.workers.dev/l/og-tester.png"), await env(), ctx);
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect(r.headers.get("content-type")).toBe("image/png");
    expect([...bytes.slice(1, 4)].map((c) => String.fromCharCode(c)).join("")).toBe("PNG");
    // WhatsApp drops the picture from a preview when it is too heavy.
    expect(bytes.length).toBeLessThan(300_000);
  });

  it("offers iPhones the web app in place of the APK, and lets either view be forced", async () => {
    const html = await (await handle(new Request("https://eti.teshlabs.workers.dev/tester"), await env(), ctx)).text();
    // The view is picked before the first paint, so neither button flashes up on the wrong phone.
    expect(html.indexOf("classList.add(ios ?")).toBeLessThan(html.indexOf("<body>"));
    expect(html).toContain('class="btn for-ios" href="/"');
    expect(html).toContain('class="btn for-android" href="/download/eti.apk"');
    expect(html).toContain("html.ios .for-android, html.android .for-ios { display: none !important; }");
    expect(html).toContain('href="?os=ios"');
    expect(html).toContain('href="?os=android"');
    // The label above the wordmark once said Android on the iPhone view too.
    expect(html).toContain('<span class="for-android">Android</span><span class="for-ios">iPhone, on the web</span>');
  });

  it("lists what to test, step by step, and says plainly what Etí does", async () => {
    const html = await (await handle(new Request("https://eti.teshlabs.workers.dev/tester"), await env(), ctx)).text();
    expect(html).toContain('<section class="sec" id="test">');
    expect(html).toContain('href="#test">What to test</a>');
    // Testers act on these; each test needs all three parts or it is not testable.
    const tests = html.match(/<li(?: class="[^"]*")?><h3>/g) ?? [];
    expect(tests.length).toBeGreaterThanOrEqual(15);
    expect((html.match(/<dt>Do<\/dt>/g) ?? []).length).toBe(tests.length);
    expect((html.match(/<dt>Tell me<\/dt>/g) ?? []).length).toBe(tests.length);
    // The feedback test must carry the ear and speaker warning, and only for rehearsal.
    expect(html).toContain("Rehearsal only, never in a service.");
    expect(html).toContain("Tells you what to change.");
    // It speaks to the tester, who may be a new volunteer or a trained engineer, never about a third person.
    expect(html.toLowerCase()).not.toContain("volunteer");
  });

  it("serves every app screen the tester page shows", async () => {
    const e = await env();
    const html = await (await handle(new Request("https://eti.teshlabs.workers.dev/tester"), e, ctx)).text();
    const shots = [...new Set([...html.matchAll(/\/l\/s\/[a-z]+\.webp/g)].map((m) => m[0]))];
    expect(shots.length).toBe(4);
    for (const shot of shots) {
      const r = await handle(new Request(`https://eti.teshlabs.workers.dev${shot}`), e, ctx);
      const bytes = new Uint8Array(await r.arrayBuffer());
      expect(r.headers.get("content-type")).toBe("image/webp");
      expect(String.fromCharCode(...bytes.slice(8, 12))).toBe("WEBP");
    }
  });

  it("leaves the app and its self-update files to the static assets", async () => {
    const e = await env();
    for (const path of ["/", "/updates/manifest.json", "/install.html", "/models/band-head.json"]) {
      const r = await handle(new Request(`https://eti.teshlabs.workers.dev${path}`), e, ctx);
      expect(await r.text()).toBe(`asset ${path}`);
    }
  });
});

describe("health", () => {
  it("says which bindings this deploy has, and nothing more", async () => {
    const r = await handle(new Request("https://eti.teshlabs.workers.dev/api/health"), await env(), ctx);
    expect(await r.json()).toEqual({ store: true, writing: false });
  });
});

describe("download", () => {
  it("streams the APK from this host as a file to save, never sending the tester to GitHub", async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () => new Response("apk-bytes", { headers: { "content-length": "9" } }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await handle(new Request("https://eti.teshlabs.workers.dev/download/eti.apk"), await env(), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/vnd.android.package-archive");
    expect(r.headers.get("content-disposition")).toContain("attachment");
    expect(r.headers.get("location")).toBeNull();
    expect(await r.text()).toBe("apk-bytes");
    expect(fetchMock.mock.calls[0]?.[0]).toContain("releases/download/latest-debug/eti-debug.apk");
  });

  it("says so in plain words when the file cannot be fetched", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    const r = await handle(new Request("https://eti.teshlabs.workers.dev/download/eti.apk"), await env(), ctx);
    expect(r.status).toBe(502);
    expect(await r.text()).toContain("not available right now");
  });
});

type Line = { text: string } | { voice: Blob; seconds?: number };

/** The form the review chat sends: its lines in order, each voice note as voice0, voice1... */
function reviewForm(lines: Line[], fields: Record<string, string> = {}): FormData {
  const fd = new FormData();
  const messages: unknown[] = [];
  let n = 0;
  for (const line of lines) {
    if ("text" in line) messages.push({ kind: "text", text: line.text });
    else {
      messages.push({ kind: "voice", seconds: line.seconds ?? 0 });
      fd.append(`voice${n++}`, line.voice, "note.webm");
    }
  }
  fd.append("messages", JSON.stringify(messages));
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  return fd;
}

const PW = { authorization: "Bearer correct horse battery" };
const post = (e: Env, fd: FormData) => handle(new Request("https://eti.teshlabs.workers.dev/api/feedback", { method: "POST", body: fd }), e, ctx);

describe("reviews", () => {
  it("keeps a typed review and shows it, newest first, only with the inbox password", async () => {
    const e = await env();
    expect((await post(e, reviewForm([{ text: "Caught the keys" }, { text: "Missed the bass once" }], { rating: "4", who: "Ada, Grace Chapel", mixer: "Behringer XR18" }))).status).toBe(200);
    await new Promise((r) => setTimeout(r, 5));
    expect((await post(e, reviewForm([{ text: "Said trumpet with no trumpet" }], { rating: "2" }))).status).toBe(200);

    const denied = await handle(new Request("https://eti.teshlabs.workers.dev/api/feedback"), e, ctx);
    expect(denied.status).toBe(401);
    const wrongPw = await handle(new Request("https://eti.teshlabs.workers.dev/api/feedback", { headers: { authorization: "Bearer guess" } }), e, ctx);
    expect(wrongPw.status).toBe(401);

    const r = await handle(new Request("https://eti.teshlabs.workers.dev/api/feedback", { headers: PW }), e, ctx);
    const { entries } = (await r.json()) as { entries: Feedback[] };
    expect(entries.map((x) => x.rating)).toEqual([2, 4]);
    expect(entries[1]).toMatchObject({
      who: "Ada, Grace Chapel",
      mixer: "Behringer XR18",
      messages: [
        { kind: "text", text: "Caught the keys" },
        { kind: "text", text: "Missed the bass once" },
      ],
    });
  });

  it("keeps several voice notes in chat order, writes each out, and plays each back only with the password", async () => {
    const run = vi.fn(async (_model: string, input: Record<string, unknown>) => ({ text: String(input.audio).length > 10 ? "  Second note.  " : "  It caught the keyboard.  " }));
    const e = await env({ AI: { run } });
    const a = new Blob([new Uint8Array([1, 2, 3, 4])], { type: "audio/webm" });
    const b = new Blob([new Uint8Array([5, 6, 7, 8, 9, 10, 11, 12])], { type: "audio/ogg" });
    const r = await post(e, reviewForm([{ voice: a, seconds: 42 }, { text: "and one more thing" }, { voice: b, seconds: 7.25 }]));
    const { id } = (await r.json()) as { id: string };
    await Promise.all(waits);
    const saved = JSON.parse(e.FEEDBACK.data.get(`fb:${id}`) as string) as Feedback;
    expect(saved.messages).toEqual([
      { kind: "voice", n: 0, type: "audio/webm", bytes: 4, seconds: 42, transcript: "It caught the keyboard." },
      { kind: "text", text: "and one more thing" },
      { kind: "voice", n: 1, type: "audio/ogg", bytes: 8, seconds: 7.3, transcript: "Second note." },
    ]);

    expect((await handle(new Request(`https://eti.teshlabs.workers.dev/api/feedback/audio/${id}/1`), e, ctx)).status).toBe(401);
    const audio = await handle(new Request(`https://eti.teshlabs.workers.dev/api/feedback/audio/${id}/1`, { headers: PW }), e, ctx);
    expect(audio.headers.get("content-type")).toBe("audio/ogg");
    expect([...new Uint8Array(await audio.arrayBuffer())]).toEqual([5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("lets the inbox delete a review and all its voice notes, and nobody else", async () => {
    const e = await env();
    const note = new Blob([new Uint8Array([9])], { type: "audio/ogg" });
    const r = await post(e, reviewForm([{ voice: note }, { voice: note }, { text: "test" }]));
    const { id } = (await r.json()) as { id: string };
    const del = (auth?: string) => handle(new Request(`https://eti.teshlabs.workers.dev/api/feedback/${id}`, { method: "DELETE", headers: auth ? { authorization: auth } : {} }), e, ctx);
    expect((await del()).status).toBe(401);
    expect(e.FEEDBACK.data.size).toBe(3);
    expect((await del(PW.authorization)).status).toBe(200);
    expect(e.FEEDBACK.data.size).toBe(0);
  });

  it("turns away an empty review, an over-long voice note, too many notes and a robot, keeping none of them", async () => {
    const e = await env();
    expect((await post(e, reviewForm([{ text: "   " }], { who: "Ada" }))).status).toBe(400);
    expect((await post(e, reviewForm([{ voice: new Blob([new Uint8Array(2_600_000)]) }]))).status).toBe(413);
    const tiny = new Blob([new Uint8Array([1])]);
    expect((await post(e, reviewForm(Array.from({ length: 7 }, () => ({ voice: tiny }))))).status).toBe(413);
    const broken = new FormData();
    broken.append("messages", "{not json");
    expect((await post(e, broken)).status).toBe(400);
    // The robot is thanked so it does not try again, but nothing is written.
    expect((await post(e, reviewForm([{ text: "buy now" }], { website: "http://spam.example" }))).status).toBe(200);
    expect(e.FEEDBACK.data.size).toBe(0);
  });

  it("keeps a review that is only a rating", async () => {
    const e = await env();
    expect((await post(e, reviewForm([], { rating: "5" }))).status).toBe(200);
  });

  it("lets Daniel change the inbox password, after which only the new one opens it", async () => {
    const e = await env();
    const set = await handle(new Request("https://eti.teshlabs.workers.dev/api/feedback/password", { method: "POST", headers: { authorization: "Bearer correct horse battery" }, body: JSON.stringify({ password: "a new longer password" }) }), e, ctx);
    expect(set.status).toBe(200);
    const open = (pw: string) => handle(new Request("https://eti.teshlabs.workers.dev/api/feedback", { headers: { authorization: `Bearer ${pw}` } }), e, ctx);
    expect((await open("correct horse battery")).status).toBe(401);
    expect((await open("a new longer password")).status).toBe(200);
  });
});

describe("passwords and transcripts", () => {
  it("checks a password against its stored hash and refuses anything else", async () => {
    const stored = await hashPassword("sunday morning", 1000);
    expect(await checkPassword("sunday morning", stored)).toBe(true);
    expect(await checkPassword("sunday mornin", stored)).toBe(false);
    expect(await checkPassword("", stored)).toBe(false);
    expect(await checkPassword("sunday morning", undefined)).toBe(false);
    expect(await checkPassword("sunday morning", "nonsense")).toBe(false);
  });

  it("falls back to the second model when the first cannot read the note, and gives up quietly", async () => {
    const run = vi.fn(async (model: string) => {
      if (model.includes("turbo")) throw new Error("unsupported format");
      return { text: "Second model" };
    });
    expect(await whisper({ run }, new Uint8Array([1]).buffer)).toBe("Second model");
    expect(await whisper({ run: async () => ({}) }, new Uint8Array([1]).buffer)).toBe("");
  });
});
