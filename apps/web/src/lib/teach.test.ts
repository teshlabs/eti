import { describe, expect, it } from "vitest";
import { defaultInputs } from "./setup";
import { defaultMixer } from "./mixer-setup";
import { teachSteps } from "./teach";

describe("the teaching steps", () => {
  it("starts with the quiet room, then the main voice, and only teaches what the church has", () => {
    const mixer = defaultMixer(defaultInputs());
    const steps = teachSteps(mixer);
    expect(steps[0]?.id).toBe("silence");
    expect(steps[1]?.id).toBe("main-voice");
    expect(steps[1]?.optional).toBe(false);
    const have = new Set(mixer.channels.map((c) => c.role));
    expect(steps.some((s) => s.id === "horns")).toBe(have.has("saxophone") || have.has("trumpet") || have.has("trombone") || have.has("flute") || have.has("horns"));
    expect(steps.slice(2).every((s) => s.optional)).toBe(true);
  });

  it("gives every step a plain ask and a positive length", () => {
    for (const s of teachSteps(defaultMixer(defaultInputs()))) {
      expect(s.ask.length).toBeGreaterThan(10);
      expect(s.seconds).toBeGreaterThan(0);
    }
  });
});
