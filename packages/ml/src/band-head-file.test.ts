import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mlpProbabilities, parseMlpHead, type MlpHeadMeta } from "./head-mlp";
import { instrumentNode } from "./instruments";

// The round 6 band heads as the app ships them, read the way the app reads them, so a file that does
// not match its weights, or takes an entry the app cannot name or with a bar it cannot reach, never
// reaches a phone.
const dir = new URL("../../../apps/web/public/models/", import.meta.url);

function load(name: string): { meta: MlpHeadMeta; bytes: ArrayBuffer } {
  const meta = JSON.parse(readFileSync(new URL(`${name}.json`, dir), "utf8")) as MlpHeadMeta;
  const buf = readFileSync(new URL(`${name}.bin`, dir));
  return { meta, bytes: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
}

describe.each([
  ["band-head", "mn10", 960],
  ["band-head-yamnet", "yamnet", 1024],
])("shipped %s", (name, ear, embedding) => {
  const { meta, bytes } = load(name);

  it("matches its weights and its ear", () => {
    expect(meta.ear).toBe(ear);
    expect(meta.embedding).toBe(embedding);
    expect(() => parseMlpHead(meta, bytes)).not.toThrow();
  });

  it("takes piano and guitars, each entry one the app can name, with a bar it can reach", () => {
    expect(meta.takes).toContain("acoustic-piano");
    expect(meta.takes).toContain("guitars");
    for (const id of meta.takes ?? []) {
      expect(meta.ids).toContain(id);
      expect(instrumentNode(id)).toBeDefined();
      const t = meta.thresholds[id];
      expect(typeof t).toBe("number");
      expect(t as number).toBeGreaterThan(0);
      expect(t as number).toBeLessThan(1);
    }
  });

  // Daniel, 19 and 20 Dec 2026: nothing named that is not playing. These named their family on solo
  // recordings of other instruments more often than round 5 at every bar tried, so round 5 keeps them.
  it("leaves voices, horns, woodwind and bass to the church head", () => {
    for (const id of ["voices", "saxophone", "trumpet", "trombone", "horns", "woodwind", "flute", "clarinet", "bass"]) expect(meta.takes).not.toContain(id);
  });

  it("gives a probability between 0 and 1 for every entry", () => {
    const head = parseMlpHead(meta, bytes);
    const input = Array.from({ length: meta.embedding * 2 }, (_, i) => Math.sin(i * 0.37) * 0.5);
    const p = mlpProbabilities(head, input);
    for (const id of meta.ids) {
      expect(p[id]).toBeGreaterThanOrEqual(0);
      expect(p[id]).toBeLessThanOrEqual(1);
    }
  });
});
