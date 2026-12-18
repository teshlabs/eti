import { describe, expect, it, vi } from "vitest";
import { createAlerts, DEFAULT_ALERT_PREFS, HOLD_SECONDS, PATTERNS, readAlertPrefs, writeAlertPrefs, type AlertEvent, type AlertPrefs } from "./alerts";

function setup(opts: { away?: boolean; prefs?: Partial<AlertPrefs>; canNotify?: boolean } = {}) {
  let t = 0;
  let away = opts.away ?? false;
  const prefs: AlertPrefs = { ...DEFAULT_ALERT_PREFS, ...opts.prefs };
  const vibrate = vi.fn();
  const notify = vi.fn(async () => opts.canNotify ?? true);
  const hold = vi.fn();
  const alerts = createAlerts({ now: () => t, prefs: () => prefs, away: () => away, vibrate, notify, hold });
  return {
    alerts,
    vibrate,
    notify,
    hold,
    prefs,
    at(seconds: number) {
      t = seconds * 1000;
    },
    setAway(next: boolean) {
      away = next;
    },
  };
}

const feedback: AlertEvent = { kind: "feedback", level: "urgent", title: "Feedback is ringing", body: "Pull the vocal mic down." };
const worse: AlertEvent = { kind: "worse", level: "attention", title: "That didn't help", body: "Put it back." };
const tip: AlertEvent = { kind: "tip", level: "nudge", title: "New tip", body: "" };

describe("createAlerts on screen", () => {
  it("only vibrates, harder for what matters more", async () => {
    const s = setup();
    await s.alerts.raise(tip);
    s.at(10);
    await s.alerts.raise(worse);
    s.at(20);
    await s.alerts.raise(feedback);
    expect(s.vibrate.mock.calls.map((c) => c[0])).toEqual([PATTERNS.nudge, PATTERNS.attention, PATTERNS.urgent]);
    expect(s.notify).not.toHaveBeenCalled();
  });

  it("never plays a sound while the volunteer is looking, even with the sound on", async () => {
    const s = setup({ prefs: { sound: "away" } });
    await s.alerts.raise(feedback);
    expect(s.notify).not.toHaveBeenCalled();
    expect(s.hold).not.toHaveBeenCalled();
  });

  it("does not repeat the same alert before its wait is over", async () => {
    const s = setup();
    expect(await s.alerts.raise(feedback)).toBe("vibrated");
    s.at(10);
    expect(await s.alerts.raise(feedback)).toBe("skipped");
    s.at(21);
    expect(await s.alerts.raise(feedback)).toBe("vibrated");
  });

  it("keeps a gap between two different alerts unless the second is urgent", async () => {
    const s = setup();
    await s.alerts.raise(tip);
    s.at(1);
    expect(await s.alerts.raise(worse)).toBe("skipped");
    expect(await s.alerts.raise(feedback)).toBe("vibrated");
  });

  it("stays still with vibration off", async () => {
    const s = setup({ prefs: { vibration: false } });
    expect(await s.alerts.raise(feedback)).toBe("skipped");
    expect(s.vibrate).not.toHaveBeenCalled();
  });
});

describe("createAlerts with the phone put away", () => {
  it("lets only urgent alerts through", async () => {
    const s = setup({ away: true });
    expect(await s.alerts.raise(tip)).toBe("skipped");
    expect(await s.alerts.raise(worse)).toBe("skipped");
    expect(await s.alerts.raise(feedback)).toBe("notified");
  });

  it("posts a silent notice by default, so the phone only vibrates", async () => {
    const s = setup({ away: true });
    await s.alerts.raise(feedback);
    expect(s.notify).toHaveBeenCalledWith({ title: feedback.title, body: feedback.body, sound: false });
    expect(s.hold).not.toHaveBeenCalled();
  });

  it("plays the sound only when it was turned on, and holds the readings while it plays", async () => {
    const s = setup({ away: true, prefs: { sound: "away" } });
    s.at(100);
    await s.alerts.raise(feedback);
    expect(s.notify).toHaveBeenCalledWith(expect.objectContaining({ sound: true }));
    expect(s.hold).toHaveBeenCalledWith(100_000 + HOLD_SECONDS * 1000);
  });

  it("does nothing with both vibration and sound off", async () => {
    const s = setup({ away: true, prefs: { vibration: false, sound: "off" } });
    expect(await s.alerts.raise(feedback)).toBe("skipped");
    expect(s.notify).not.toHaveBeenCalled();
  });

  it("can try again soon when an older app build could not post the notice", async () => {
    const s = setup({ away: true, canNotify: false });
    expect(await s.alerts.raise(feedback)).toBe("skipped");
    s.setAway(false);
    expect(await s.alerts.raise(feedback)).toBe("vibrated");
  });
});

describe("alert preferences", () => {
  it("starts with vibration on and the sound off", () => {
    expect(readAlertPrefs({ getItem: () => null })).toEqual({ vibration: true, sound: "off" });
  });

  it("keeps what the volunteer chose", () => {
    const store = new Map<string, string>();
    writeAlertPrefs({ setItem: (k, v) => store.set(k, v) }, { vibration: false, sound: "away" });
    expect(readAlertPrefs({ getItem: (k) => store.get(k) ?? null })).toEqual({ vibration: false, sound: "away" });
  });

  it("falls back to the defaults for anything it does not recognise", () => {
    expect(readAlertPrefs({ getItem: () => '{"vibration":"yes","sound":"loud"}' })).toEqual({ vibration: true, sound: "off" });
    expect(readAlertPrefs({ getItem: () => "not json" })).toEqual({ vibration: true, sound: "off" });
  });
});
