import { describe, expect, it } from "vitest";
import { calibrate, runService } from "./service";

const offset = calibrate();

// Etí is opened in the middle of loud worship: it never heard the room quiet, and no soundcheck silence was saved.
// The gate must not stay shut waiting for a quiet that is not coming.
describe("starting in the middle of loud worship", () => {
  // A boomy mix at worship level: the sub is too heavy from the first second.
  const loud = { seconds: 40, moment: "worship" as const, db: 62, boomDb: 18, speech: true };

  it("gives advice within 10 seconds when the recogniser hears singing", () => {
    const run = runService({ roomSeconds: 0, volunteerDelaySeconds: 5, scenes: [loud] }, offset);
    expect(run.advice.length).toBeGreaterThan(0);
    expect(run.advice[0]?.t).toBeLessThanOrEqual(10);
  }, 60_000);

  it("with a saved soundcheck silence the same start also gets advice within 10 seconds", () => {
    const run = runService({ roomSeconds: 30, volunteerDelaySeconds: 5, scenes: [loud] }, offset);
    expect(run.advice[0]?.t).toBeLessThanOrEqual(10);
  }, 60_000);

  it("stays quiet when nothing is recognised and no quiet was ever heard", () => {
    const run = runService({ roomSeconds: 0, volunteerDelaySeconds: 5, scenes: [{ ...loud, speech: false }] }, offset);
    expect(run.advice).toEqual([]);
  }, 60_000);
});
