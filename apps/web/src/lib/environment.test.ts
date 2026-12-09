import { describe, expect, it } from "vitest";
import { watchEnvironment, type EnvironmentSources, type EnvironmentState } from "./environment";

class Target {
  private listeners = new Map<string, Set<() => void>>();
  addEventListener(type: string, l: () => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)?.add(l);
  }
  removeEventListener(type: string, l: () => void): void {
    this.listeners.get(type)?.delete(l);
  }
  fire(type: string): void {
    for (const l of this.listeners.get(type) ?? []) l();
  }
  count(): number {
    return [...this.listeners.values()].reduce((n, s) => n + s.size, 0);
  }
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function rig() {
  const doc = Object.assign(new Target(), { visibilityState: "visible" });
  const win = new Target();
  const battery = Object.assign(new Target(), { level: 0.8, charging: false });
  const permission = Object.assign(new Target(), { state: "granted" });
  let pressure: ((r: { state: string }[]) => void) | null = null;
  let disconnected = false;
  const nav = { onLine: true, getBattery: async () => battery, permissions: { query: async () => permission } };
  const sources: EnvironmentSources = {
    document: doc,
    window: win,
    navigator: nav,
    PressureObserver: class {
      constructor(cb: (r: { state: string }[]) => void) {
        pressure = cb;
      }
      observe(): void {}
      disconnect(): void {
        disconnected = true;
      }
    },
  };
  const seen: EnvironmentState[] = [];
  const stop = watchEnvironment(sources, (s) => seen.push(s));
  return { doc, win, nav, battery, permission, seen, stop, last: () => seen[seen.length - 1] as EnvironmentState, pressure: (state: string) => pressure?.([{ state }]), disconnected: () => disconnected, listeners: () => doc.count() + win.count() + battery.count() + permission.count() };
}

describe("environment", () => {
  it("starts from what the page can already tell", async () => {
    const r = rig();
    await tick();
    expect(r.last()).toEqual({ visible: true, online: true, battery: { level: 0.8, charging: false }, hot: false, micPermission: "granted" });
  });

  it("notices the page being hidden by a call or a locked screen, and coming back", () => {
    const r = rig();
    r.doc.visibilityState = "hidden";
    r.doc.fire("visibilitychange");
    expect(r.last().visible).toBe(false);
    r.doc.visibilityState = "visible";
    r.doc.fire("visibilitychange");
    expect(r.last().visible).toBe(true);
  });

  it("notices the network going and coming back", () => {
    const r = rig();
    r.nav.onLine = false;
    r.win.fire("offline");
    expect(r.last().online).toBe(false);
    r.nav.onLine = true;
    r.win.fire("online");
    expect(r.last().online).toBe(true);
  });

  it("follows the battery level and charging", async () => {
    const r = rig();
    await tick();
    r.battery.level = 0.1;
    r.battery.fire("levelchange");
    expect(r.last().battery).toEqual({ level: 0.1, charging: false });
    r.battery.charging = true;
    r.battery.fire("chargingchange");
    expect(r.last().battery?.charging).toBe(true);
  });

  it("calls the phone hot only at serious or critical processor pressure", () => {
    const r = rig();
    r.pressure("fair");
    expect(r.last().hot).toBe(false);
    r.pressure("serious");
    expect(r.last().hot).toBe(true);
    r.pressure("nominal");
    expect(r.last().hot).toBe(false);
  });

  it("notices the microphone permission being taken away", async () => {
    const r = rig();
    await tick();
    r.permission.state = "denied";
    r.permission.fire("change");
    expect(r.last().micPermission).toBe("denied");
  });

  it("stops listening to everything when stopped", async () => {
    const r = rig();
    await tick();
    r.stop();
    expect(r.listeners()).toBe(0);
    expect(r.disconnected()).toBe(true);
  });

  it("leaves unknown what a phone does not report", async () => {
    const doc = Object.assign(new Target(), { visibilityState: "visible" });
    const seen: EnvironmentState[] = [];
    watchEnvironment({ document: doc, window: new Target(), navigator: { onLine: true } }, (s) => seen.push(s));
    await tick();
    expect(seen[seen.length - 1]).toEqual({ visible: true, online: true, battery: null, hot: false, micPermission: "unknown" });
  });
});
