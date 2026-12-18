import { describe, expect, it } from "vitest";
import { readBalanceMethod, writeBalanceMethod } from "./balance-method";

function memory(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) } as Storage;
}

describe("balance method switch", () => {
  it("is frame by frame by default, the old way after choosing it, and back after clearing", () => {
    const s = memory();
    expect(readBalanceMethod(s)).toBe("frames");
    writeBalanceMethod(s, "templates");
    expect(readBalanceMethod(s)).toBe("templates");
    writeBalanceMethod(s, "frames");
    expect(readBalanceMethod(s)).toBe("frames");
  });
  it("treats blocked storage as the default", () => {
    expect(readBalanceMethod({ getItem: () => { throw new Error("blocked"); } })).toBe("frames");
  });
});
