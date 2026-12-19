import { describe, expect, it } from "vitest";
import { steadyHearingOn } from "./steady-switch";

describe("steady hearing switch", () => {
  it("is on by default, off only when the phone says so", () => {
    expect(steadyHearingOn(null)).toBe(true);
    expect(steadyHearingOn({ getItem: () => null })).toBe(true);
    expect(steadyHearingOn({ getItem: () => "off" })).toBe(false);
    expect(steadyHearingOn({ getItem: () => { throw new Error("blocked"); } })).toBe(true);
  });
});
