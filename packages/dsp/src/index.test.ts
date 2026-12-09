import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "./index";

describe("@eti/dsp", () => {
  it("loads", () => {
    expect(PACKAGE_NAME).toBe("@eti/dsp");
  });
});
