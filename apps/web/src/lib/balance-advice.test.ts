import { describe, expect, it } from "vitest";
import { readBalanceAdvice, writeBalanceAdvice } from "./balance-advice";

function memory(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) } as Storage;
}

describe("balance advice switch", () => {
  it("is off by default, on after writing, off again after clearing", () => {
    const s = memory();
    expect(readBalanceAdvice(s)).toBe(false);
    writeBalanceAdvice(s, true);
    expect(readBalanceAdvice(s)).toBe(true);
    writeBalanceAdvice(s, false);
    expect(readBalanceAdvice(s)).toBe(false);
  });
  it("treats blocked storage as off", () => {
    expect(readBalanceAdvice({ getItem: () => { throw new Error("blocked"); } })).toBe(false);
  });
});
