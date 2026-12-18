import { describe, expect, it } from "vitest";
import { instrumentNode } from "@eti/ml";
import { claimRate, hear, loadHearing } from "./hears";
import { generator, mix, pinkNoise, quietRooms } from "./room-noise";

/**
 * Daniel's room at 5:05 am, Dec 18: no fan, no lights, no traffic, a small petrol generator in the
 * next building. Etí said "Keys" at 98 to 99% and held it. These run the shipped YAMNet, head and
 * calibration on synthetic rooms with nothing musical in them, so the fix cannot quietly come undone.
 */

const RATE = 48000;

describe("what Etí hears in a room with no music", () => {
  it("names no instrument in any of the quiet rooms", async () => {
    const models = await loadHearing("yamnet");
    for (const room of quietRooms(RATE, 8)) {
      const frames = await hear(models, room.samples, RATE);
      expect(claimRate(frames), room.name).toBe(0);
      expect(frames.at(-1)?.frame.heard, room.name).toMatch(/^(silence|room-noise)$/);
    }
  }, 120_000);

  it("even with the room gate off, a generator is not read as keys: keys needs support beyond the head", async () => {
    const models = await loadHearing("yamnet");
    const room = mix(generator(8, RATE, -45, 22), pinkNoise(8, RATE, -66, 15));
    const frames = await hear(models, room, RATE, { roomGate: false });
    expect(frames.filter((f) => f.timeSeconds >= 2).some((f) => f.frame.playing.some((d) => instrumentNode(d.id)?.family === "keys"))).toBe(false);
  }, 60_000);
});
