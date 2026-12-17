import { describe, expect, it } from "vitest";
import { iconHref, readLogo, writeLogo } from "./logo.svelte";

const memory = (): Storage => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as unknown as Storage;
};

describe("the logo choice", () => {
  it("defaults to the original mark and keeps the cream one once chosen", () => {
    const s = memory();
    expect(readLogo(s)).toBe("original");
    writeLogo(s, "cream");
    expect(readLogo(s)).toBe("cream");
    writeLogo(s, "original");
    expect(readLogo(s)).toBe("original");
  });

  it("survives storage that throws or is missing", () => {
    const broken = { getItem: () => { throw new Error("blocked"); } } as unknown as Storage;
    expect(readLogo(broken)).toBe("original");
    expect(readLogo(null)).toBe("original");
  });

  it("points the tab icon at a file that exists", () => {
    expect(iconHref("cream")).toBe("/icon-cream.svg");
    expect(iconHref("original")).toBe("/icon.svg");
  });
});
