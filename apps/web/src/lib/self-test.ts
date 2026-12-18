import { registerPlugin } from "@capacitor/core";

/** The middle value; for an even count, the mean of the two middle ones. Empty gives NaN. */
export function median(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

/** Memory figures in megabytes, and where they came from. */
export interface MemoryReading {
  /** The app's main process (Android proportional set size), or Chrome's JavaScript heap in a browser. */
  megabytes: number;
  source: "process" | "js-heap";
  /** Memory still free on the phone, Android only. Its drop while the models load includes the web view's renderer. */
  freeMegabytes: number | null;
}

interface EtiBarsMemory {
  memory(): Promise<{ pssKb: number; availKb: number }>;
}
const EtiBars = registerPlugin<EtiBarsMemory>("EtiBars");

/**
 * The best memory figure this platform gives. In the Android app: the main process and the phone's
 * free memory, from the native side. In a browser only Chrome's JavaScript heap is available, which
 * leaves out wasm memory and says less. Null when neither is there.
 */
export async function readMemory(native: boolean, perf: Performance = performance, plugin: EtiBarsMemory = EtiBars): Promise<MemoryReading | null> {
  if (native) {
    try {
      const { pssKb, availKb } = await plugin.memory();
      if (Number.isFinite(pssKb) && pssKb > 0) return { megabytes: pssKb / 1024, source: "process", freeMegabytes: availKb > 0 ? availKb / 1024 : null };
    } catch {
      // An older app without the method: fall through to what the browser knows.
    }
  }
  const heap = (perf as Performance & { memory?: { usedJSHeapSize?: number } }).memory?.usedJSHeapSize;
  return typeof heap === "number" && heap > 0 ? { megabytes: heap / 1048576, source: "js-heap", freeMegabytes: null } : null;
}

/**
 * Memory the models took, in megabytes: the drop in the phone's free memory when that is known
 * (it covers the renderer, where wasm runs), else the rise in what this app holds. Null when the
 * readings cannot be compared. Other apps can move free memory too, so this is a field estimate.
 */
export function modelMemory(before: MemoryReading | null, after: MemoryReading | null): number | null {
  if (!before || !after || before.source !== after.source) return null;
  if (before.freeMegabytes !== null && after.freeMegabytes !== null) return Math.max(0, before.freeMegabytes - after.freeMegabytes);
  return Math.max(0, after.megabytes - before.megabytes);
}

/** One battery reading, kept between self-tests so two of them give a drain rate. */
export interface BatteryMark {
  at: number;
  level: number;
  charging: boolean;
}

const BATTERY_KEY = "eti.selftest.battery";

/**
 * Battery used per hour between two readings, in percent. Only meaningful when the phone was not
 * charging at either reading and at least ten minutes passed; otherwise null, rather than a
 * figure that would mislead.
 */
export function drainPerHour(before: BatteryMark | null, now: BatteryMark): number | null {
  if (!before || before.charging || now.charging) return null;
  const hours = (now.at - before.at) / 3_600_000;
  if (hours < 1 / 6) return null;
  const used = (before.level - now.level) * 100;
  return used < 0 ? null : used / hours;
}

export function readBatteryMark(storage: Pick<Storage, "getItem">): BatteryMark | null {
  try {
    const parsed = JSON.parse(storage.getItem(BATTERY_KEY) ?? "null") as BatteryMark | null;
    return parsed && typeof parsed.at === "number" && typeof parsed.level === "number" && typeof parsed.charging === "boolean" ? parsed : null;
  } catch {
    return null;
  }
}

export function writeBatteryMark(storage: Pick<Storage, "setItem">, mark: BatteryMark): void {
  try {
    storage.setItem(BATTERY_KEY, JSON.stringify(mark));
  } catch {
    // Storage full or blocked: the next test simply has no earlier reading.
  }
}

/** Budgets from docs/plan.md section 11 that the self-test checks. */
export const SELF_TEST_BUDGET = { memoryMb: 150, earMs: 40, batteryPerHour: 8 } as const;
