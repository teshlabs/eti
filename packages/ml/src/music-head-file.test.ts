import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mlpProbabilities, parseMlpHead, type MlpHeadMeta } from "./head-mlp";

// The round 4 music heads as the app ships them, read the way the app reads them, so a file that
// does not match its weights or takes an entry it cannot claim never reaches a phone.
const dir = new URL("../../../apps/web/public/models/", import.meta.url);

function load(name: string): { meta: MlpHeadMeta; bytes: ArrayBuffer } {
  const meta = JSON.parse(readFileSync(new URL(`${name}.json`, dir), "utf8")) as MlpHeadMeta;
  const buf = readFileSync(new URL(`${name}.bin`, dir));
  return { meta, bytes: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
}

describe.each([
  ["music-head", "mn10", 960],
  ["music-head-yamnet", "yamnet", 1024],
])("shipped %s", (name, ear, embedding) => {
  const { meta, bytes } = load(name);

  it("matches its weights and its ear", () => {
    expect(meta.ear).toBe(ear);
    expect(meta.embedding).toBe(embedding);
    expect(() => parseMlpHead(meta, bytes)).not.toThrow();
  });

  it("takes only entries it has, each with a threshold it can reach", () => {
    expect(meta.takes?.length ?? 0).toBeGreaterThan(0);
    for (const id of meta.takes ?? []) {
      expect(meta.ids).toContain(id);
      const t = meta.thresholds[id];
      expect(typeof t).toBe("number");
      expect(t as number).toBeLessThan(1);
    }
  });

  // Daniel, 19 Dec 2026: no phantom instruments. These named instruments that were not playing too
  // often through a church on the real-music checks, so the trimmed file leaves them to round 3.
  it("leaves violin, cello, trumpet, trombone and piano to the church head", () => {
    for (const id of ["violin", "cello", "trumpet", "trombone", "acoustic-piano"]) expect(meta.takes).not.toContain(id);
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
