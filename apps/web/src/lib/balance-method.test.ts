import { describe, expect, it } from "vitest";
import { DEFAULT_BALANCE_METHOD, readBalanceMethod, writeBalanceMethod } from "./balance-method";

function memory(): Storage {
  const m = new Map<string, string>();
  const s: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
  return s as Storage;
}

describe("balance method switch", () => {
  it("is the fine fit by default, any older way after choosing it, and back after choosing the default", () => {
    const s = memory();
    expect(DEFAULT_BALANCE_METHOD).toBe("fine");
    expect(readBalanceMethod(s)).toBe("fine");
    writeBalanceMethod(s, "templates");
    expect(readBalanceMethod(s)).toBe("templates");
    writeBalanceMethod(s, "frames");
    expect(readBalanceMethod(s)).toBe("frames");
    writeBalanceMethod(s, "fine");
    expect(readBalanceMethod(s)).toBe("fine");
    expect(s.getItem("eti.balanceMethod")).toBeNull();
  });

  it("keeps the old way for a phone that chose it before the fine fit existed", () => {
    const s = memory();
    s.setItem("eti.balanceMethod", "templates");
    expect(readBalanceMethod(s)).toBe("templates");
  });

  it("treats blocked storage or an unknown value as the default", () => {
    expect(readBalanceMethod({ getItem: () => { throw new Error("blocked"); } })).toBe("fine");
    expect(readBalanceMethod({ getItem: () => "something" })).toBe("fine");
  });
});
