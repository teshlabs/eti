/**
 * Spending limits, so a bug or a bad actor cannot run up the bill. Counts live in a KV namespace:
 * one per device per day, one per device per month, and one for everyone per month. KV is not
 * atomic, so under a burst the true count can pass a cap by a few; the caps are a ceiling on cost,
 * not an exact meter.
 */

export interface KvLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

export interface Caps {
  deviceDaily: number;
  deviceMonthly: number;
  monthly: number;
}

/**
 * Generous on purpose. Testing runs on Daniel's existing API credit and the budget question waits
 * until launch (docs/answers.md 16). The per-address limit and Turnstile, not these numbers, are what
 * keep strangers off the key. Set the real caps in wrangler.jsonc vars when the budget is decided.
 */
export const DEFAULT_CAPS: Caps = { deviceDaily: 1000, deviceMonthly: 20000, monthly: 500000 };

export function readCaps(vars: { DEVICE_DAILY_CAP?: string | undefined; DEVICE_MONTHLY_CAP?: string | undefined; MONTHLY_CAP?: string | undefined }): Caps {
  const n = (v: string | undefined, d: number): number => {
    const parsed = v === undefined ? NaN : Number.parseInt(v, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : d;
  };
  return { deviceDaily: n(vars.DEVICE_DAILY_CAP, DEFAULT_CAPS.deviceDaily), deviceMonthly: n(vars.DEVICE_MONTHLY_CAP, DEFAULT_CAPS.deviceMonthly), monthly: n(vars.MONTHLY_CAP, DEFAULT_CAPS.monthly) };
}

const day = (d: Date): string => d.toISOString().slice(0, 10);
const month = (d: Date): string => d.toISOString().slice(0, 7);

export type CapVerdict = { ok: true } | { ok: false; which: "device-daily" | "device-monthly" | "monthly" };

/** Checks every cap and, if all pass, counts this call. Calls that are refused are not counted. */
export async function spend(kv: KvLike, deviceId: string, caps: Caps, now: Date = new Date()): Promise<CapVerdict> {
  const keys = { daily: `d:${deviceId}:${day(now)}`, devMonth: `dm:${deviceId}:${month(now)}`, month: `m:${month(now)}` };
  const read = async (k: string): Promise<number> => Number.parseInt((await kv.get(k)) ?? "0", 10) || 0;
  const [daily, devMonth, all] = await Promise.all([read(keys.daily), read(keys.devMonth), read(keys.month)]);
  if (daily >= caps.deviceDaily) return { ok: false, which: "device-daily" };
  if (devMonth >= caps.deviceMonthly) return { ok: false, which: "device-monthly" };
  if (all >= caps.monthly) return { ok: false, which: "monthly" };
  const DAY = 2 * 24 * 3600;
  const MONTH = 35 * 24 * 3600;
  await Promise.all([kv.put(keys.daily, String(daily + 1), { expirationTtl: DAY }), kv.put(keys.devMonth, String(devMonth + 1), { expirationTtl: MONTH }), kv.put(keys.month, String(all + 1), { expirationTtl: MONTH })]);
  return { ok: true };
}
