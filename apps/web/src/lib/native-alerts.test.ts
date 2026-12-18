import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PATTERNS } from "./alerts";

const here = dirname(fileURLToPath(import.meta.url));
const main = resolve(here, "../../../android/android/app/src/main");
const java = (name: string): string => readFileSync(resolve(main, "java/com/teshlabs/eti", name), "utf8");

describe("the Android alert plugin", () => {
  it("is registered under the name the web code asks for", () => {
    expect(java("MainActivity.java")).toContain("registerPlugin(EtiAlertsPlugin.class)");
    expect(java("EtiAlertsPlugin.java")).toContain('@CapacitorPlugin(name = "EtiAlerts")');
    expect(readFileSync(resolve(here, "alert-device.ts"), "utf8")).toContain('registerPlugin<EtiAlertsPlugin>("EtiAlerts")');
  });

  it("buzzes a phone that is put away with the same urgent pattern as on screen", () => {
    const native = /URGENT = \{0, ([\d, ]+)\}/.exec(java("EtiAlertsPlugin.java"))?.[1];
    expect(native?.split(",").map((n) => Number(n.trim()))).toEqual([...PATTERNS.urgent]);
  });

  it("ships a short, quiet chime: a real wave file under 2 s, peaking well below full scale", () => {
    const wav = readFileSync(resolve(main, "res/raw/eti_alert.wav"));
    expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
    expect(wav.toString("ascii", 8, 12)).toBe("WAVE");
    const rate = wav.readUInt32LE(24);
    const samples = (wav.length - 44) / 2;
    expect(samples / rate).toBeLessThan(2);
    let peak = 0;
    for (let i = 44; i < wav.length; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)));
    expect(20 * Math.log10(peak / 32767)).toBeLessThan(-12);
  });
});
