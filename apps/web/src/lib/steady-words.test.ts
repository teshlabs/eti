import { describe, expect, it } from "vitest";
import { createSteady } from "./steady-words";

const words = (hold = 4) =>
  createSteady<string>({
    key: (w) => w,
    holdSeconds: hold,
    urgent: (w) => w.startsWith("Feedback"),
  });

/** Feeds one reading every half second from `from` for `seconds`, and returns what was shown at each. */
function run(steady: ReturnType<typeof words>, readings: Array<[string, number]>, from = 0): string[] {
  const shown: string[] = [];
  let t = from;
  for (const [word, seconds] of readings) {
    for (let i = 0; i < seconds * 2; i++) {
      shown.push(steady.update(t, word));
      t += 0.5;
    }
  }
  return shown;
}

describe("steady words", () => {
  it("shows the first reading at once", () => {
    expect(words().update(0, "Sounding good.")).toBe("Sounding good.");
  });

  it("waits for a new reading to hold before showing it", () => {
    const shown = run(words(4), [
      ["Sounding good.", 2],
      ["Waiting for the music.", 6],
    ]);
    // 2 s of good, then the new words need 4 s: readings 4..11 are still good, 12 on are the new words.
    expect(shown.slice(0, 12).every((w) => w === "Sounding good.")).toBe(true);
    expect(shown.slice(12).every((w) => w === "Waiting for the music.")).toBe(true);
  });

  it("does not change for a reading that flickers between two others", () => {
    const flicker: Array<[string, number]> = [];
    for (let i = 0; i < 20; i++) flicker.push([i % 2 === 0 ? "Etí is not sure right now." : "Waiting for the music.", 1.5]);
    const shown = run(words(4), [["Sounding good.", 1], ...flicker]);
    expect(new Set(shown)).toEqual(new Set(["Sounding good."]));
  });

  it("does not restart the wait for a brief return of the shown reading", () => {
    const shown = run(words(4), [
      ["Sounding good.", 1],
      ["Waiting for the music.", 2],
      ["Sounding good.", 0.5],
      ["Waiting for the music.", 3],
    ]);
    expect(shown.at(-1)).toBe("Waiting for the music.");
  });

  it("ends a change when the shown reading comes back for longer than the grace", () => {
    const shown = run(words(4), [
      ["Sounding good.", 1],
      ["Waiting for the music.", 3],
      ["Sounding good.", 2],
      ["Waiting for the music.", 2],
    ]);
    expect(shown.at(-1)).toBe("Sounding good.");
  });

  it("shows feedback at once and lets it go quickly once it stops", () => {
    const steady = words(4);
    const shown = run(steady, [
      ["Sounding good.", 3],
      ["Feedback. Turn down the vocal mic now.", 1],
      ["Sounding good.", 2],
    ]);
    expect(shown[6]).toBe("Feedback. Turn down the vocal mic now.");
    // Leaving the alarm takes one second, not four.
    expect(shown[9]).toBe("Feedback. Turn down the vocal mic now.");
    expect(shown[10]).toBe("Sounding good.");
  });

  it("keeps the details of the shown reading current", () => {
    const steady = createSteady<{ kind: string; amount: number }>({
      key: (v) => v.kind,
      holdSeconds: 4,
    });
    steady.update(0, { kind: "fix", amount: 3 });
    expect(steady.update(0.5, { kind: "fix", amount: 4 }).amount).toBe(4);
  });

  it("starts again after a reset", () => {
    const steady = words(4);
    steady.update(0, "Sounding good.");
    steady.reset();
    expect(steady.update(1, "Waiting for the music.")).toBe("Waiting for the music.");
  });
});
