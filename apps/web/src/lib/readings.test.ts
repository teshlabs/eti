import type { AnalysisFrame, Card, ZoneReading } from "@eti/engine";
import { describe, expect, it } from "vitest";
import { formatHz, metricName, metricValue, microphoneLine, nearestGeqBand, readingGroups, type ReadingsInput } from "./readings";

function frame(over: Partial<AnalysisFrame> = {}): AnalysisFrame {
  return {
    timeSeconds: 30,
    guard: { confidence: 0.9, issues: [], levelDbfs: -30 },
    loudness: { momentaryLufs: -20, shortTermLufs: -21.4 },
    level: { zSlowDbfs: -30, aSlowDbfs: -30, cSlowDbfs: -22 },
    leqFramesDbfs: [],
    leqA: { leq1: -31, leq10: -32, leq60: -33, coveredSeconds: 60 },
    bands: { centres: [], levelsDb: [] },
    lowEnd: { subDb: -40, sustainedDb: -45, peakDb: -35, punchDb: 8, kickCount: 0, coveredSeconds: 3 },
    sibilance: { sibilanceDb: -50, voiceDb: -40, ratioDb: -10 },
    feedback: { timeSeconds: 30, status: "clear", tones: [] },
    ...over,
  } as AnalysisFrame;
}

function card(state: Card["state"], before: number | null = null, after: number | null = null): Card {
  const problemId = "keys-covering-vocals";
  return {
    problemId,
    title: "The keys cover the voice",
    advice: { problemId, causeId: "c", fix: { control: "channel.fader", action: "down" }, amountDb: 3, limited: false, channel: { n: 3, role: "keys", name: "Keyboard" }, symptom: "x", instruction: "Bring the keyboard down a little.", where: "Channel 3, Keyboard: the fader.", numbers: "-3 dB on the fader", reason: "x", sentence: "", notes: [], steps: [] },
    severity: 2, confidence: 0.78, fixability: 1, score: 1, state, before, after, undo: null, doneAt: null, windowSeconds: null,
  };
}

const zones: ZoneReading[] = [
  { name: "Boom", relativeDb: 5, targetDb: 3, deviationDb: 2.1, status: "good" },
  { name: "Warmth", relativeDb: 7.4, targetDb: 2, deviationDb: 5.4, status: "high" },
  { name: "Body", relativeDb: 0, targetDb: 0, deviationDb: 0, status: "good" },
  { name: "Clarity", relativeDb: -3, targetDb: -2, deviationDb: -1, status: "good" },
  { name: "Air", relativeDb: -13, targetDb: -8, deviationDb: -5, status: "low" },
];

function input(over: Partial<ReadingsInput> = {}): ReadingsInput {
  return {
    frame: frame(),
    offsetDb: 114,
    card: null,
    metrics: {},
    zones,
    toleranceDb: 4,
    clarity: null,
    programPresent: true,
    moment: { label: "Worship", how: "Picked up automatically, 82% of recent listening" },
    microphone: "48 kHz, one channel, phone processing off",
    ...over,
  };
}

const allText = (i: ReadingsInput): string =>
  readingGroups(i)
    .flatMap((g) => [g.title, g.note ?? "", ...g.rows.flatMap((r) => [r.label, r.value, r.detail ?? ""])])
    .join("\n");

describe("pitches", () => {
  it("reads like a graphic EQ: Hz under 1 kHz, kHz above", () => {
    expect(formatHz(315)).toBe("315 Hz");
    expect(formatHz(1000)).toBe("1 kHz");
    expect(formatHz(2512)).toBe("2.51 kHz");
    expect(formatHz(2500)).toBe("2.5 kHz");
    expect(formatHz(12500)).toBe("12.5 kHz");
    expect(formatHz(48000)).toBe("48 kHz");
  });
  it("finds the nearest slider on a log scale", () => {
    expect(nearestGeqBand(2600)).toBe(2500);
    expect(nearestGeqBand(2850)).toBe(3150);
    expect(nearestGeqBand(1100)).toBe(1000);
  });
});

describe("metrics in words", () => {
  it("names a metric by the first sentence of what it means", () => {
    expect(metricName("zone.warmth.dev_db")).toBe("Warmth zone (160 to 400 Hz) against its target");
  });
  it("gives each unit its own form", () => {
    expect(metricValue("zone.warmth.dev_db", 5.24)).toBe("+5.2 dB");
    expect(metricValue("zone.warmth.dev_db", -1)).toBe("-1.0 dB");
    expect(metricValue("feedback.freq_hz", 2500)).toBe("2.5 kHz");
    expect(metricValue("room.rt60_s", 1.84)).toBe("1.8 s");
    expect(metricValue("feedback.risk", 0.5)).toBe("0.50");
    expect(metricValue("level.dose_fraction", 0.42)).toBe("42%");
  });
});

describe("Show numbers", () => {
  it("never shows code-shaped text: no braces, no field names, no true or false", () => {
    const text = allText(input({ card: card("todo"), metrics: { "band.vocal_cover_db": 4.6 }, offsetDb: null }));
    expect(text).not.toMatch(/[{}[\]"]/);
    expect(text).not.toMatch(/\b(true|false|null|undefined|NaN|Infinity)\b/);
    // camelCase field names, with kHz the one unit that legitimately looks like one.
    expect(text.replace(/kHz/g, "")).not.toMatch(/[a-z]+[A-Z][a-z]+/);
  });

  it("puts the numbers behind the fix first: what was measured, what counts as fixed and how sure", () => {
    const groups = readingGroups(input({ card: card("todo"), metrics: { "band.vocal_cover_db": 4.6 } }));
    expect(groups[0]!.id).toBe("fix");
    expect(groups[0]!.title).toBe("Behind this fix: the keys cover the voice");
    expect(groups[0]!.rows).toEqual([
      { label: "Measured now", value: "+4.6 dB", detail: "How much keys or guitars fill the same range as the voice", tone: "off" },
      { label: "Counts as fixed", value: "Drops by 2.0 dB" },
      { label: "How sure", value: "78%" },
    ]);
  });

  it("after a check, shows before and after in the problem's own unit", () => {
    const rows = readingGroups(input({ card: card("helped", 4.6, 1.9) }))[0]!.rows;
    expect(rows[0]).toMatchObject({ label: "Before", value: "+4.6 dB" });
    expect(rows[1]).toMatchObject({ label: "After", value: "+1.9 dB", detail: "Etí wanted it to drop by 2.0 dB" });
  });

  it("says Not measured yet rather than a blank when the engine has no value", () => {
    expect(readingGroups(input({ card: card("todo") }))[0]!.rows[0]!.value).toBe("Not measured yet");
  });

  it("gives a ringing tone's pitch, how fast it grows and the slider to pull", () => {
    const f = frame({ feedback: { timeSeconds: 30, status: "ringing", tones: [{ frequency: 2512, levelDb: -20, growthDbPerSecond: 6.1, ageSeconds: 1.2, state: "ringing" }] } });
    const fb = readingGroups(input({ frame: f })).find((g) => g.id === "feedback")!;
    expect(fb.rows).toEqual([{ label: "Ringing", value: "2.51 kHz", detail: "Growing 6.1 dB a second, for 1.2 s. Nearest graphic EQ slider 2.5 kHz.", tone: "danger" }]);
  });

  it("says None when no tone is building", () => {
    expect(readingGroups(input()).find((g) => g.id === "feedback")!.rows).toEqual([{ label: "Tones building", value: "None" }]);
  });

  it("calibrated levels are in dB(A) and dB(C) with the bass weight between them", () => {
    const rows = readingGroups(input()).find((g) => g.id === "level")!.rows;
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ["Now, A-weighted", "84.0 dB(A)"],
      ["Now, C-weighted", "92.0 dB(C)"],
      ["Bass weight", "+8.0 dB"],
      ["Average, last minute", "83.0 dB(A)"],
      ["Average, last 10 minutes", "82.0 dB(A)"],
      ["Loudness, last 3 s", "-21.4 LUFS"],
    ]);
  });

  it("an uncalibrated phone shows dBFS and says why once, never a made-up sound pressure", () => {
    const level = readingGroups(input({ offsetDb: null })).find((g) => g.id === "level")!;
    expect(level.rows[0]!.value).toBe("-30.0 dBFS");
    expect(level.rows.some((r) => r.value.includes("dB(A)"))).toBe(false);
    expect(level.note).toContain("not calibrated");
  });

  it("with nothing playing, says the levels are room noise and leaves the tone out", () => {
    const groups = readingGroups(input({ programPresent: false }));
    expect(groups.find((g) => g.id === "level")!.note).toContain("room's own noise");
    expect(groups.some((g) => g.id === "tone")).toBe(false);
  });

  it("gives each tone zone against its target, with its range and a verdict", () => {
    const tone = readingGroups(input()).find((g) => g.id === "tone")!;
    expect(tone.rows[1]).toEqual({ label: "Warmth", value: "+5.4 dB", detail: "160 to 400 Hz. Too much.", tone: "off" });
    expect(tone.rows[4]).toMatchObject({ label: "Air", value: "-5.0 dB", detail: "5 to 20 kHz. Too little." });
    expect(tone.note).toBe("0 dB is on target. Within 4 dB either way counts as right.");
  });

  it("adds the speech index and the gap over the pauses only while someone speaks", () => {
    expect(readingGroups(input()).some((g) => g.id === "words")).toBe(false);
    const words = readingGroups(input({ clarity: { sti: 0.52, word: "Mostly clear", snrDb: 12.34, cause: "noise" } })).find((g) => g.id === "words")!;
    expect(words.rows.map((r) => r.value)).toEqual(["0.52", "12.3 dB"]);
  });

  it("says what is happening, how well Etí can hear and the microphone in words", () => {
    const f = frame({ guard: { confidence: 0.35, issues: ["handling"], levelDbfs: -30 } });
    const rows = readingGroups(input({ frame: f })).find((g) => g.id === "listening")!.rows;
    expect(rows).toEqual([
      { label: "What is happening", value: "Worship", detail: "Picked up automatically, 82% of recent listening" },
      { label: "Listening quality", value: "35%", detail: "Lower because the phone is being handled.", tone: "off" },
      { label: "Microphone", value: "48 kHz, one channel, phone processing off" },
    ]);
  });

  it("shows the listening-quality meter's figure with its two largest causes and what each takes off", () => {
    const quality = {
      score: 0.62,
      reasons: [
        { id: "muffled" as const, penalty: 0.25, words: "The sound reaching the microphone is muffled." },
        { id: "moving" as const, penalty: 0.1, words: "The phone is moving." },
        { id: "peaks" as const, penalty: 0.03, words: "Peaks." },
      ],
    };
    const row = readingGroups(input({ quality })).find((g) => g.id === "listening")!.rows[1];
    expect(row).toEqual({ label: "Listening quality", value: "62%", detail: "Down 25%: The sound reaching the microphone is muffled. Down 10%: The phone is moving.", tone: "plain" });
  });

  it("shows a clean figure with no reasons when nothing takes anything off", () => {
    const row = readingGroups(input({ quality: { score: 1, reasons: [] } })).find((g) => g.id === "listening")!.rows[1];
    expect(row).toEqual({ label: "Listening quality", value: "100%", tone: "plain" });
  });
});

describe("the microphone line", () => {
  it("reads 48 kHz, one channel, phone processing off", () => {
    expect(microphoneLine({ contextSampleRate: 48000, trackSampleRate: 48000, channelCount: 1, processingOff: true })).toBe("48 kHz, one channel, phone processing off");
  });
  it("falls back to the audio graph's rate and says when processing is not reported", () => {
    expect(microphoneLine({ contextSampleRate: 44100, trackSampleRate: null, channelCount: null, processingOff: null })).toBe("44.1 kHz, phone processing not reported");
  });
  it("is null without a capture", () => {
    expect(microphoneLine(null)).toBeNull();
  });
});
