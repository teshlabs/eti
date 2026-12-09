import { describe, expect, it } from "vitest";
import { PACKAGE_NAME } from "./index";

describe("@eti/replay", () => {
  it("loads", () => {
    expect(PACKAGE_NAME).toBe("@eti/replay");
  });
});
