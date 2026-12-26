import { describe, expect, it } from "vitest";
import { DEFAULT_CAPS, readCaps, spend, type KvLike } from "./caps";
import { cleanNote, ground } from "./ground";
import { handle, verifyTurnstile, type BrainResponse, type Env, type RateLimiter } from "./index";
import { parseModelOutput, userContent } from "./model";
import { parseRequest, type BrainRequest } from "./request";

const DEVICE = "device-0123456789abcdef";

function request(over: Partial<BrainRequest> = {}): BrainRequest {
  return {
    deviceId: DEVICE,
    kind: "live",
    moment: "speaking",
    confidence: 0.9,
    metrics: { "zone.boom.dev_db": 7 },
    flags: { "mixer.digital": true },
    instruments: {},
    active: [{ problem: "low-end-too-heavy", severity: 2 }],
    mixer: {
      profileId: "behringer-xr18",
      gear: { geq: true, subAux: true, comp: false },
      channels: [
        { n: 1, role: "pastor" },
        { n: 2, role: "lead" },
      ],
    },
    recent: [],
    ...over,
  };
}

function fakeKv(): KvLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, async get(k) { return data.get(k) ?? null; }, async put(k, v) { data.set(k, v); } };
}

const subDown = { problem: "low-end-too-heavy", control: "sub.level", action: "down", amountDb: 3, reason: "The bass is covering the words." };

describe("request checking", () => {
  it("accepts a well-formed request", () => {
    expect(parseRequest(request()).ok).toBe(true);
  });

  it("refuses anything outside the shape", () => {
    const bad = (patch: Record<string, unknown>): string => {
      const r = parseRequest({ ...request(), ...patch });
      return r.ok ? "ok" : r.error;
    };
    expect(bad({ audio: "AAAA" })).toMatch(/Unknown field audio/);
    expect(bad({ deviceId: "short" })).toMatch(/deviceId/);
    expect(bad({ kind: "chat" })).toMatch(/kind/);
    expect(bad({ confidence: 2 })).toMatch(/confidence/);
    expect(bad({ metrics: { "made.up": 1 } })).toMatch(/Unknown metric/);
    expect(bad({ flags: { "feedback.ringing": "yes" } })).toMatch(/true or false/);
    expect(bad({ active: [{ problem: "not-a-problem", severity: 2 }] })).toMatch(/not in the bank/);
    expect(bad({ mixer: { profileId: "nope", gear: { geq: true, subAux: true, comp: true }, channels: [] } })).toMatch(/profileId/);
  });

  it("does not take channel names, so nothing a volunteer typed leaves the phone", () => {
    const withName = request();
    (withName.mixer.channels[0] as Record<string, unknown>)["name"] = "Pastor Daniel";
    const parsed = parseRequest(withName);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(JSON.stringify(parsed.value)).not.toContain("Pastor Daniel");
  });
});

describe("grounding", () => {
  it("keeps a recommendation tied to a measured problem and a real fix", () => {
    const { accepted, dropped } = ground(request(), [subDown]);
    expect(dropped).toEqual([]);
    expect(accepted).toHaveLength(1);
    expect(accepted[0]?.instruction).toMatch(/sub/i);
    expect(accepted[0]?.note).toBe("The bass is covering the words.");
  });

  it("drops a problem that was not measured", () => {
    const { accepted, dropped } = ground(request(), [{ problem: "thin-overall", control: "main.geq", action: "boost" }]);
    expect(accepted).toEqual([]);
    expect(dropped[0]?.why).toMatch(/not a problem that was measured/);
  });

  it("drops a control the problem does not offer", () => {
    const { accepted, dropped } = ground(request(), [{ problem: "low-end-too-heavy", control: "channel.gain", action: "down" }]);
    expect(accepted).toEqual([]);
    expect(dropped[0]?.why).toMatch(/not a fix this problem offers/);
  });

  it("never lets an amount grow past the bank's or the mixer's step limit", () => {
    const { accepted } = ground(request(), [{ ...subDown, amountDb: 40 }]);
    const limit = 6;
    expect(accepted[0]?.amountDb).toBeLessThanOrEqual(limit);
    const small = ground(request(), [{ ...subDown, amountDb: 1 }]).accepted[0];
    expect(small?.amountDb).toBe(1);
  });

  it("drops a fix that needs a channel this church does not have", () => {
    const noChannels = request({ active: [{ problem: "sibilance", severity: 2 }], mixer: { ...request().mixer, channels: [{ n: 1, role: "kit" }] } });
    const { accepted, dropped } = ground(noChannels, [{ problem: "sibilance", control: "channel.eq", action: "cut" }]);
    expect(accepted).toEqual([]);
    expect(dropped.length).toBe(1);
  });

  it("raises nothing while a tone is ringing, even when the model asks", () => {
    const ringing = request({ active: [{ problem: "thin-overall", severity: 2 }], flags: { "feedback.ringing": true } });
    const { accepted, dropped } = ground(ringing, [{ problem: "thin-overall", control: "main.geq", action: "boost" }]);
    expect(accepted).toEqual([]);
    expect(dropped[0]?.why).toMatch(/ringing/);
  });

  it("keeps at most three and never the same fix twice", () => {
    const { accepted, dropped } = ground(request(), [subDown, subDown]);
    expect(accepted).toHaveLength(1);
    expect(dropped[0]?.why).toBe("said twice");
  });

  it("passes on the model's words only when they are plain", () => {
    expect(cleanNote("Turn it down a little.")).toBe("Turn it down a little.");
    expect(cleanNote("See https://example.com/now")).toBeNull();
    expect(cleanNote("<b>bold</b>")).toBeNull();
    expect(cleanNote("a\u0000b\n\nc")).toBe("a b c");
    expect(cleanNote("x".repeat(400))?.length).toBeLessThanOrEqual(160);
  });
});

describe("model output checking", () => {
  it("refuses an answer that is not in the strict shape", () => {
    expect(parseModelOutput({ recommendations: [], extra: 1 }).ok).toBe(false);
    expect(parseModelOutput({ recommendations: [{ problem: "x", control: "channel.laser", action: "down" }] }).ok).toBe(false);
    expect(parseModelOutput({ recommendations: [{ problem: "x", control: "sub.level", action: "down", amountDb: "lots" }] }).ok).toBe(false);
    expect(parseModelOutput("hello").ok).toBe(false);
    expect(parseModelOutput({ recommendations: [subDown] }).ok).toBe(true);
  });

  it("shows the model the situation and the allowed fixes, and no audio or names", () => {
    const text = userContent(request());
    expect(text).toContain("low-end-too-heavy");
    expect(text).toContain("sub.level");
    expect(text).not.toContain("Pastor mic");
  });
});

describe("caps", () => {
  it("stops a device at its daily cap and does not count refused calls", async () => {
    const kv = fakeKv();
    const caps = { deviceDaily: 2, deviceMonthly: 100, monthly: 100 };
    const now = new Date("2026-12-09T10:00:00Z");
    expect((await spend(kv, DEVICE, caps, now)).ok).toBe(true);
    expect((await spend(kv, DEVICE, caps, now)).ok).toBe(true);
    expect(await spend(kv, DEVICE, caps, now)).toEqual({ ok: false, which: "device-daily" });
    expect(kv.data.get(`m:2026-12`)).toBe("2");
    // The next day the device has a fresh allowance.
    expect((await spend(kv, DEVICE, caps, new Date("2026-12-10T10:00:00Z"))).ok).toBe(true);
  });

  it("stops everyone at the monthly cap", async () => {
    const kv = fakeKv();
    const caps = { deviceDaily: 100, deviceMonthly: 100, monthly: 1 };
    const now = new Date("2026-12-09T10:00:00Z");
    expect((await spend(kv, "aaaaaaaaaaaaaaaa", caps, now)).ok).toBe(true);
    expect(await spend(kv, "bbbbbbbbbbbbbbbb", caps, now)).toEqual({ ok: false, which: "monthly" });
  });

  it("reads caps from config and falls back to safe defaults", () => {
    expect(readCaps({ DEVICE_DAILY_CAP: "5" }).deviceDaily).toBe(5);
    expect(readCaps({ DEVICE_DAILY_CAP: "lots" }).deviceDaily).toBe(DEFAULT_CAPS.deviceDaily);
  });
});

describe("the Worker", () => {
  const post = (body: unknown, headers: Record<string, string> = {}): Request => new Request("https://brain.test/advise", { method: "POST", body: JSON.stringify(body), headers: { "x-eti-app-check": "good-token", "cf-connecting-ip": "203.0.113.7", ...headers } });
  const allowAll: RateLimiter = { limit: async () => ({ success: true }) };
  const env = (over: Partial<Env> = {}): Env => ({ ANTHROPIC_API_KEY: "test-key-not-real", USAGE: fakeKv(), MODEL_LIVE: "live-model", MODEL_REPORT: "report-model", IP_LIMIT: allowAll, TURNSTILE_SECRET: "turnstile-secret", ...over });
  const verifyAppCheck = async (token: string): Promise<boolean> => token === "good-token";
  const deps = (output: unknown) => ({ runModel: async () => output, now: () => new Date("2026-12-09T10:00:00Z"), verifyAppCheck });

  it("answers with grounded advice and names the configured model", async () => {
    const res = await handle(post(request()), env(), deps({ recommendations: [subDown] }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as BrainResponse;
    expect(body.recommendations[0]?.problem).toBe("low-end-too-heavy");
    expect(body.model).toBe("live-model");
  });

  it("uses the report model for a report", async () => {
    let used = "";
    await handle(post(request({ kind: "report" })), env(), { now: () => new Date(), verifyAppCheck, runModel: async (c) => ((used = c.model), { recommendations: [] }) });
    expect(used).toBe("report-model");
  });

  it("drops what is not grounded before it reaches the app", async () => {
    const res = await handle(post(request()), env(), deps({ recommendations: [{ problem: "low-end-too-heavy", control: "main.fader", action: "up" }, subDown] }));
    const body = (await res.json()) as BrainResponse;
    expect(body.recommendations).toHaveLength(1);
    expect(body.dropped).toHaveLength(1);
  });

  it("spends nothing and calls nothing when there is nothing to reason about or the listening is poor", async () => {
    let calls = 0;
    const d = { now: () => new Date(), verifyAppCheck, runModel: async () => (calls++, { recommendations: [] }) };
    for (const r of [request({ active: [] }), request({ confidence: 0.3 })]) {
      const res = await handle(post(r), env(), d);
      expect(res.status).toBe(200);
      expect(((await res.json()) as BrainResponse).recommendations).toEqual([]);
    }
    expect(calls).toBe(0);
  });

  it("refuses to run without the key or the counter, so the app falls back to its own advice", async () => {
    expect((await handle(post(request()), env({ ANTHROPIC_API_KEY: undefined }), deps({}))).status).toBe(503);
    expect((await handle(post(request()), env({ USAGE: undefined }), deps({}))).status).toBe(503);
    expect((await handle(post(request()), env({ MODEL_LIVE: undefined }), deps({}))).status).toBe(503);
  });

  it("answers 429 once a cap is reached", async () => {
    const e = env({ DEVICE_DAILY_CAP: "1" });
    expect((await handle(post(request()), e, deps({ recommendations: [] }))).status).toBe(200);
    const res = await handle(post(request()), e, deps({ recommendations: [] }));
    expect(res.status).toBe(429);
    expect(((await res.json()) as { which: string }).which).toBe("device-daily");
  });

  it("answers 502 when the model fails or answers off shape, without leaking its words", async () => {
    const failing = { now: () => new Date(), verifyAppCheck, runModel: async () => { throw new Error("boom secret-detail"); } };
    const res = await handle(post(request()), env(), failing);
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain("secret-detail");
    const bad = await handle(post(request()), env(), deps({ recommendations: "nope" }));
    expect(bad.status).toBe(502);
  });

  it("rejects bad requests, big bodies and wrong methods", async () => {
    expect((await handle(post({ nope: 1 }), env(), deps({}))).status).toBe(400);
    expect((await handle(new Request("https://brain.test/advise", { method: "POST", body: "{not json", headers: { "x-eti-app-check": "good-token" } }), env(), deps({}))).status).toBe(400);
    expect((await handle(new Request("https://brain.test/advise", { method: "POST", body: "x".repeat(20000), headers: { "x-eti-app-check": "good-token" } }), env(), deps({}))).status).toBe(413);
    expect((await handle(new Request("https://brain.test/advise"), env(), deps({}))).status).toBe(405);
    expect((await handle(new Request("https://brain.test/other"), env(), deps({}))).status).toBe(404);
  });

  it("reports whether it is set up, without showing the key", async () => {
    const res = await handle(new Request("https://brain.test/health"), env(), deps({}));
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ ok: true, configured: true });
    expect(text).not.toContain("test-key-not-real");
  });

  it("allows only the configured origins to call from a browser", async () => {
    const e = env({ ALLOWED_ORIGINS: "https://app.example.org" });
    const ok = await handle(post(request({ active: [] }), { origin: "https://app.example.org" }), e, deps({}));
    expect(ok.headers.get("access-control-allow-origin")).toBe("https://app.example.org");
    const other = await handle(post(request({ active: [] }), { origin: "https://evil.example" }), e, deps({}));
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });

  describe("who may call it", () => {
    function counting(): { calls: number; deps: ReturnType<typeof deps> & { runModel: () => Promise<unknown> } } {
      const state = { calls: 0, deps: null as never };
      state.deps = { runModel: async () => (state.calls++, { recommendations: [] }), now: () => new Date("2026-12-09T10:00:00Z"), verifyAppCheck } as never;
      return state;
    }

    it("limits each address, before reading the body or calling the model", async () => {
      const seen: string[] = [];
      const limiter: RateLimiter = { limit: async ({ key }) => (seen.push(key), { success: seen.length <= 2 }) };
      const c = counting();
      const e = env({ IP_LIMIT: limiter });
      expect((await handle(post(request()), e, c.deps)).status).toBe(200);
      expect((await handle(post(request()), e, c.deps)).status).toBe(200);
      const third = await handle(post(request()), e, c.deps);
      expect(third.status).toBe(429);
      expect(((await third.json()) as { error: string }).error).toBe("rate-limit");
      expect(c.calls).toBe(2);
      expect(seen).toEqual(["203.0.113.7", "203.0.113.7", "203.0.113.7"]);
    });

    it("counts a call with no address in a shared bucket instead of letting it through uncounted", async () => {
      const seen: string[] = [];
      const limiter: RateLimiter = { limit: async ({ key }) => (seen.push(key), { success: true }) };
      const req = new Request("https://brain.test/advise", { method: "POST", body: JSON.stringify(request()), headers: { "x-eti-app-check": "good-token" } });
      await handle(req, env({ IP_LIMIT: limiter }), deps({ recommendations: [] }));
      expect(seen).toEqual(["unknown"]);
    });

    it("refuses a call with no app-check token", async () => {
      const c = counting();
      const req = new Request("https://brain.test/advise", { method: "POST", body: JSON.stringify(request()), headers: { "cf-connecting-ip": "203.0.113.7" } });
      expect((await handle(req, env(), c.deps)).status).toBe(401);
      expect(c.calls).toBe(0);
    });

    it("refuses a token Cloudflare does not accept, and spends nothing", async () => {
      const c = counting();
      const kv = fakeKv();
      const res = await handle(post(request(), { "x-eti-app-check": "forged" }), env({ USAGE: kv }), c.deps);
      expect(res.status).toBe(403);
      expect(c.calls).toBe(0);
      expect(kv.data.size).toBe(0);
    });

    it("refuses to run when the limiter or the app-check secret is not set up", async () => {
      expect((await handle(post(request()), env({ IP_LIMIT: undefined }), deps({}))).status).toBe(503);
      expect((await handle(post(request()), env({ TURNSTILE_SECRET: undefined }), deps({}))).status).toBe(503);
    });

    it("keeps the global monthly cap even for a caller that passes every check", async () => {
      const e = env({ MONTHLY_CAP: "1" });
      expect((await handle(post(request({ deviceId: "aaaaaaaaaaaaaaaa" })), e, deps({ recommendations: [] }))).status).toBe(200);
      const res = await handle(post(request({ deviceId: "bbbbbbbbbbbbbbbb" })), e, deps({ recommendations: [] }));
      expect(res.status).toBe(429);
      expect(((await res.json()) as { which: string }).which).toBe("monthly");
    });
  });

  describe("the Turnstile check", () => {
    const original = globalThis.fetch;
    const answer = (body: unknown, ok = true): void => {
      globalThis.fetch = (async () => new Response(JSON.stringify(body), { status: ok ? 200 : 500 })) as typeof fetch;
    };

    it("accepts only an explicit success", async () => {
      try {
        answer({ success: true });
        expect(await verifyTurnstile("t", "s", "1.2.3.4")).toBe(true);
        answer({ success: false });
        expect(await verifyTurnstile("t", "s", null)).toBe(false);
        answer({});
        expect(await verifyTurnstile("t", "s", null)).toBe(false);
        answer({ success: true }, false);
        expect(await verifyTurnstile("t", "s", null)).toBe(false);
      } finally {
        globalThis.fetch = original;
      }
    });

    it("lets nothing through when Cloudflare cannot be reached", async () => {
      try {
        globalThis.fetch = (async () => {
          throw new Error("network down");
        }) as typeof fetch;
        expect(await verifyTurnstile("t", "s", null)).toBe(false);
      } finally {
        globalThis.fetch = original;
      }
    });
  });
});
