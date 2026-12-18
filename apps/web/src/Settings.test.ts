// @vitest-environment happy-dom
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Settings from "./Settings.svelte";

// Settings is drawn inside the Android app in these tests, so Appearance speaks as the app too.
vi.mock("@capacitor/core", async (original) => {
  const real = await original<typeof import("@capacitor/core")>();
  return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => true } };
});

let mounted: ReturnType<typeof mount> | null = null;
afterEach(() => {
  if (mounted) void unmount(mounted);
  mounted = null;
  document.body.innerHTML = "";
});

function show(over: Partial<Record<string, unknown>> = {}): HTMLElement {
  mounted = mount(Settings, {
    target: document.body,
    props: {
      account: { id: "a", name: "Daniel", email: "d@example.com", method: "email", password: null, createdAt: 0 },
      venueName: "Main church",
      onProfile: () => {},
      setupName: "Sunday",
      setupSaved: true,
      onSetup: () => {},
      roomLine: "Room checked",
      onRoomCheck: () => {},
      calibrated: false,
      onCalibrate: () => {},
      alertPrefs: { vibration: true, sound: "off" },
      onAlertPrefs: () => {},
      onTryAlert: () => {},
      alertNote: "",
      showNumbers: false,
      onShowNumbers: () => {},
      isNative: true,
      updateVersion: "1.0",
      nativeVersion: "1.0",
      updateChecked: "Just now",
      updateMessage: "",
      updateChecking: false,
      onCheckUpdate: () => {},
      usageOn: false,
      usageCount: 0,
      usageMessage: "",
      onUsageToggle: () => {},
      onUsageShare: () => {},
      onUsageDelete: () => {},
      version: "1.0",
      onAbout: () => {},
      ...over,
    },
  });
  flushSync();
  return document.body;
}

const button = (body: HTMLElement, text: string): HTMLButtonElement =>
  [...body.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.includes(text))!;

describe("Settings", () => {
  it("holds the account, the sound and room, appearance, alerts, the live screen, updates, sharing and about", () => {
    const text = show().textContent ?? "";
    for (const part of ["Daniel", "Main church", "Band and mixer", "Room check", "Calibrate level readings", "Appearance", "Alerts", "Alert sound", "Show numbers", "Updates", "Help improve Etí", "About Etí"]) {
      expect(text).toContain(part);
    }
  });

  it("opens the profile from the account card", () => {
    const onProfile = vi.fn();
    show({ onProfile });
    button(document.body, "Daniel").click();
    expect(onProfile).toHaveBeenCalledOnce();
  });

  it("changes only the vibration when the switch is pressed", () => {
    const onAlertPrefs = vi.fn();
    show({ onAlertPrefs });
    const sw = (name: string): HTMLButtonElement =>
      [...document.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find((b) => b.textContent?.includes(name))!;
    sw("Vibration").click();
    expect(onAlertPrefs).toHaveBeenCalledWith({ vibration: false, sound: "off" });
  });

  it("turns the opening sound off and remembers it", () => {
    localStorage.removeItem("eti.openingSound");
    show({});
    const sw = [...document.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find((b) => b.textContent?.includes("Opening sound"))!;
    expect(sw.getAttribute("aria-checked")).toBe("true");
    sw.click();
    flushSync();
    expect(localStorage.getItem("eti.openingSound")).toBe("off");
    expect(sw.getAttribute("aria-checked")).toBe("false");
    localStorage.removeItem("eti.openingSound");
  });

  it("turns the sound on for a phone that is put away, and says it never sounds in the room", () => {
    const onAlertPrefs = vi.fn();
    const body = show({ onAlertPrefs });
    body.querySelector<HTMLButtonElement>('[aria-label="Alert sound"] [role="radio"]:not([aria-checked="true"])')!.click();
    expect(onAlertPrefs).toHaveBeenCalledWith({ vibration: true, sound: "away" });
    void unmount(mounted!);
    mounted = null;
    document.body.innerHTML = "";
    expect(show({ alertPrefs: { vibration: true, sound: "away" } }).textContent).toContain("never sounds in the room");
  });

  it("cannot try an alert with both vibration and sound off", () => {
    expect(button(show({ alertPrefs: { vibration: false, sound: "off" } }), "Try the alert").disabled).toBe(true);
  });

  it("leaves updates out in a browser", () => {
    expect(show({ isNative: false }).textContent).not.toContain("Check for updates");
  });

  it("never calls itself a browser inside the app", () => {
    expect(show().textContent?.toLowerCase()).not.toContain("browser");
  });
});
