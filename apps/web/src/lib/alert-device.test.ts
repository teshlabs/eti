import { beforeEach, describe, expect, it, vi } from "vitest";

// An app install from before the native alerts: native, but with no EtiAlerts plugin.
vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => false },
  registerPlugin: () => ({}),
}));
vi.mock("@capacitor/haptics", () => ({ Haptics: { impact: vi.fn(async () => undefined) }, ImpactStyle: {} }));
const playChime = vi.fn(async () => true);
vi.mock("./chime", () => ({ playChime: () => playChime() }));

const { deviceAlertDeps, previewAlert } = await import("./alert-device");

describe("alerts on an older app install", () => {
  const vibrate = vi.fn(() => true);
  beforeEach(() => {
    playChime.mockClear();
    vibrate.mockClear();
    Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
  });

  it("buzzes and chimes from the web code when the phone is away", async () => {
    const deps = deviceAlertDeps(() => ({ vibration: true, sound: "away" }), () => undefined);
    expect(await deps.notify({ title: "Feedback is ringing", body: "", sound: true })).toBe(true);
    expect(vibrate).toHaveBeenCalledOnce();
    expect(playChime).toHaveBeenCalledOnce();
  });

  it("only buzzes when the sound is off", async () => {
    const deps = deviceAlertDeps(() => ({ vibration: true, sound: "off" }), () => undefined);
    expect(await deps.notify({ title: "x", body: "", sound: false })).toBe(true);
    expect(playChime).not.toHaveBeenCalled();
  });

  it("reports nothing delivered when the buzz is off and the chime cannot play", async () => {
    playChime.mockResolvedValueOnce(false);
    const deps = deviceAlertDeps(() => ({ vibration: false, sound: "away" }), () => undefined);
    expect(await deps.notify({ title: "x", body: "", sound: true })).toBe(false);
  });

  it("plays the chime when the alert is tried in Settings", async () => {
    expect(await previewAlert({ vibration: false, sound: "away" })).toBe("played");
  });
});
