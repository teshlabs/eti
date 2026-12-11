import type { BalanceReading } from "@eti/engine";
import { describe, expect, it } from "vitest";
import type { AnalysisFrame, Card, DecisionState } from "@eti/engine";
import { answerFor, bandLines, feedbackWatchWord, numberLines, tilesFor } from "./answer";

function frame(over: Partial<AnalysisFrame> = {}): AnalysisFrame {
  return {
    timeSeconds: 30,
    guard: { confidence: 0.9, issues: [], levelDbfs: -30 },
    loudness: { momentaryLufs: -20, shortTermLufs: -21.4 },
    level: { zSlowDbfs: -30, aSlowDbfs: -30, cSlowDbfs: -28 },
    leqFramesDbfs: [],
    leqA: { leq1: -31, leq10: -32, leq60: -33, coveredSeconds: 60 },
    bands: { centres: [], levelsDb: [] },
    lowEnd: { subDb: -40, sustainedDb: -45, peakDb: -35, punchDb: 8, kickCount: 0, coveredSeconds: 3 },
    sibilance: { sibilanceDb: -50, voiceDb: -40, ratioDb: -10 },
    feedback: { timeSeconds: 30, status: "clear", tones: [] },
    ...over,
  } as AnalysisFrame;
}

function card(problemId: string, state: Card["state"], instruction = "Reduce the keyboard a little.", channelName = "Keyboard"): Card {
  return {
    problemId,
    title: "x",
    advice: { problemId, causeId: "c", fix: { control: "channel.fader", action: "down" }, amountDb: 3, limited: false, channel: { n: 3, role: "keys", name: channelName }, symptom: "x", instruction, where: "Channel 3, Keyboard: the fader.", numbers: "-3 dB on the fader", reason: "The keys are covering the voice.", sentence: "", notes: [], steps: [] },
    severity: 2, confidence: 0.8, fixability: 1, score: 1, state, before: null, after: null, undo: null, doneAt: null, windowSeconds: null,
  };
}

const decision = (cards: Card[], status: DecisionState["status"] = "quiet"): DecisionState => ({ status, headline: "", note: "", cards, noKnob: [], log: [] });

describe("the one answer", () => {
  it("says Sounding good when the room is playing and there is nothing to fix", () => {
    const a = answerFor({ frame: frame(), decision: decision([]), level: 82, moment: "worship" });
    expect(a.text).toBe("Sounding good.");
    expect(a.act).toBe(false);
  });

  it("says Waiting for the music rather than praising a silent room", () => {
    expect(answerFor({ frame: frame(), decision: decision([]), level: 30, moment: "worship" }).text).toBe("Waiting for the music.");
    expect(answerFor({ frame: frame({ level: { zSlowDbfs: -90, aSlowDbfs: -90, cSlowDbfs: -90 } }), decision: decision([]), level: null, moment: null }).text).toBe("Waiting for the music.");
    expect(answerFor({ frame: frame(), decision: decision([]), level: 70, moment: "silence-crowd" }).text).toBe("Waiting for the music.");
  });

  it("an uncalibrated phone that hears music still says Sounding good", () => {
    expect(answerFor({ frame: frame(), decision: decision([]), level: null, moment: "worship" }).text).toBe("Sounding good.");
  });

  it("puts a fix in the PR 4 words with its where line and the two buttons", () => {
    const a = answerFor({ frame: frame(), decision: decision([card("keys-covering-vocals", "todo")], "advice"), level: 82, moment: "worship" });
    expect(a.text).toBe("Reduce the keyboard a little.");
    expect(a.where).toBe("Channel 3, Keyboard: the fader.");
    expect(a.act).toBe(true);
    expect(a.canDoIt).toBe(true);
  });

  it("puts feedback first, in front of a fix and a check, and names the channel", () => {
    const ringing = frame({ feedback: { timeSeconds: 30, status: "ringing", tones: [{ frequency: 2500, levelDb: -20, growthDbPerSecond: 6, ageSeconds: 1, state: "ringing" }] } });
    const a = answerFor({ frame: ringing, decision: decision([card("lead-vocal-buried", "checking")], "checking"), level: 85, moment: "worship" });
    expect(a.kind).toBe("feedback");
    expect(a.text).toBe("Feedback. Turn down the main voice now.");
    const named = answerFor({ frame: ringing, decision: decision([card("feedback-active", "todo", "x", "Pastor mic")], "advice"), level: 85, moment: "worship" });
    expect(named.text).toBe("Feedback. Turn down the pastor mic now.");
    expect(named.canDoIt).toBe(true);
  });

  it("asks for a still phone when the phone is being handled", () => {
    const handled = frame({ guard: { confidence: 0.4, issues: ["handling"], levelDbfs: -30 } });
    expect(answerFor({ frame: handled, decision: decision([]), level: 80, moment: null }).text).toBe("Hold the phone still.");
  });

  it("shows a quiet listening line while a change is checked, then the result in words", () => {
    const checking = answerFor({ frame: frame(), decision: decision([card("x", "checking")], "checking"), level: 82, moment: "worship" });
    expect(checking.note).toBe("Listening for the change.");
    // A long check says so, rounded to 5 s.
    const long = { ...card("x", "checking"), windowSeconds: 18 };
    expect(answerFor({ frame: frame(), decision: decision([long], "checking"), level: 82, moment: "worship" }).note).toBe("Listening for the change. This one takes about 20 seconds.");
    const edge = { ...card("x", "checking"), windowSeconds: 10 };
    expect(answerFor({ frame: frame(), decision: decision([edge], "checking"), level: 82, moment: "worship" }).note).toBe("Listening for the change.");
    expect(checking.canDoIt).toBe(false);
    const words: Array<[Card["state"], string]> = [["helped", "That helped."], ["no-change", "No change."], ["worse", "That made it worse. Put it back."], ["unclear", "Couldn't tell. The music changed."]];
    for (const [state, text] of words) expect(answerFor({ frame: frame(), decision: decision([card("x", state)]), level: 82, moment: "worship" }).text).toBe(text);
  });

  it("only a worse result is orange among the results", () => {
    expect(answerFor({ frame: frame(), decision: decision([card("x", "worse")]), level: 82, moment: null }).act).toBe(true);
    expect(answerFor({ frame: frame(), decision: decision([card("x", "helped")]), level: 82, moment: null }).act).toBe(false);
  });
});

describe("the four tiles", () => {
  const tiles = (over: Partial<Parameters<typeof tilesFor>[0]> = {}) => tilesFor({ frame: frame(), decision: decision([]), level: 82, moment: "worship", boom: { deviationDb: 0, status: "good" }, toleranceDb: 3, ...over });

  it("names the four in order and says right for a good room", () => {
    const t = tiles();
    expect(t.map((x) => x.name)).toEqual(["How loud", "The voice", "The band", "The low end"]);
    // The band has not been taught, so Etí does not claim to know the balance.
    expect(t.map((x) => x.word)).toEqual(["Right", "Clear", "Not sure", "Right"]);
  });

  const reading = (over: Partial<BalanceReading>): BalanceReading => ({ reference: "main-voice", relativeDb: {}, offDb: {}, dominant: null, confidence: 0.9, trusted: true, ...over });

  it("says Balanced only for a taught band with a trusted reading and nothing off", () => {
    expect(tiles({ balance: { taught: true, reading: reading({}) } })[2]!.word).toBe("Balanced");
    expect(tiles({ balance: { taught: true, reading: reading({ trusted: false }) } })[2]!.word).toBe("Not sure");
    expect(tiles({ balance: { taught: true, reading: null } })[2]!.word).toBe("Not sure");
  });

  it("names the part that is too loud or too quiet", () => {
    expect(tiles({ balance: { taught: true, reading: reading({ dominant: { group: "keys", overDb: 5 }, offDb: { keys: 5 } }) } })[2]!.word).toBe("The keys are too loud");
    expect(tiles({ balance: { taught: true, reading: reading({ offDb: { guitar: -6 } }) } })[2]!.word).toBe("The guitar is too quiet");
  });

  it("says too loud and too quiet for the moment, with a bar whose zone holds the right level", () => {
    expect(tiles({ level: 93 })[0]!.word).toBe("Too loud");
    expect(tiles({ level: 60 })[0]!.word).toBe("Too quiet");
    const bar = tiles()[0]!.bar!;
    expect(bar.level).toBeGreaterThan(bar.zoneLeft);
    expect(bar.level).toBeLessThan(bar.zoneLeft + bar.zoneWidth);
  });

  it("reads the voice, band and low end from what was found", () => {
    const t = tiles({ decision: decision([card("lead-vocal-buried", "todo"), card("organ-swamping", "todo", "x", "Organ")]), boom: { deviationDb: 6, status: "high" } });
    expect(t[1]!.word).toBe("Buried");
    expect(t[2]!.word).toBe("organ is off");
    expect(t[3]!.word).toBe("Too heavy");
    expect(tiles({ decision: decision([card("harsh-upper-mids", "todo")]) })[1]!.word).toBe("Harsh");
  });

  it("does not call the voice clear or the band balanced in a silent room", () => {
    const silent = frame({ guard: { confidence: 0.9, issues: ["silent"], levelDbfs: -90 } });
    const t = tilesFor({ frame: silent, decision: decision([]), level: null, moment: null, boom: null, toleranceDb: 3 });
    expect(t[1]!.word).toBe("Waiting");
    expect(t[2]!.word).toBe("Waiting");
  });

  it("waits rather than guess when nothing is measured", () => {
    const t = tilesFor({ frame: null, decision: decision([]), level: null, moment: null, boom: null, toleranceDb: 3 });
    expect(t.every((x) => x.word === "Waiting" || x.word === "Calibrate to see it")).toBe(true);
  });
});

describe("feedback watch and the numbers", () => {
  it("is calm, then watching, then ringing at a pitch", () => {
    expect(feedbackWatchWord(null)).toBe("Calm");
    expect(feedbackWatchWord(frame().feedback)).toBe("Calm");
    const tone = { frequency: 2500, levelDb: -20, growthDbPerSecond: 2, ageSeconds: 1, state: "watching" as const };
    expect(feedbackWatchWord({ timeSeconds: 1, status: "watching", tones: [tone] })).toBe("Watching 2.5 kHz");
    expect(feedbackWatchWord({ timeSeconds: 1, status: "ringing", tones: [{ ...tone, state: "ringing" }] })).toBe("Ringing near 2.5 kHz");
  });

  it("lists LAeq, loudness, dB(A), dB(C), confidence and feedback candidates, each with its window", () => {
    const f = frame({ feedback: { timeSeconds: 30, status: "watching", tones: [{ frequency: 1250, levelDb: -20, growthDbPerSecond: 1.5, ageSeconds: 2, state: "watching" }] } });
    const lines = numberLines(f, 100);
    expect(lines.map((l) => l.label)).toEqual(["LAeq 1 min", "LAeq 10 min", "LAeq 60 min", "dB(A) now (slow, 1 s)", "dB(C) now (slow, 1 s)", "Short-term loudness (3 s)", "Confidence", "Feedback candidate"]);
    expect(lines[0]!.value).toBe("69.0 dB(A)");
    expect(lines[0]!.note).toContain("calibrated");
    expect(lines[5]!.value).toBe("-21.4 LU, relative");
    expect(lines[7]!.value).toBe("1250 Hz, +1.5 dB per second");
  });

  it("without calibration shows relative levels and says the phone is not calibrated, never a made-up SPL", () => {
    const lines = numberLines(frame(), null);
    expect(lines[0]!.value).toMatch(/dBFS\(A\), relative$/);
    expect(lines[0]!.note).toContain("phone not calibrated");
    expect(lines.some((l) => l.label === "Calibration" && l.value === "phone not calibrated")).toBe(true);
  });

  it("shows -- and the reason when a level cannot be measured", () => {
    const f = frame({ level: { zSlowDbfs: Number.NEGATIVE_INFINITY, aSlowDbfs: Number.NEGATIVE_INFINITY, cSlowDbfs: Number.NEGATIVE_INFINITY } });
    expect(numberLines(f, 100)[3]!.value).toBe("-- (nothing measured yet)");
  });
});

describe("the raw band readings", () => {
  const centres = [50, 63, 80, 100, 125, 1000];
  const levels = [-60, -55, -50, -45, -40, -30];
  const lines = bandLines(centres, levels);
  it("says not reliable on this phone below what the analysis can resolve", () => {
    expect(lines[0]!.value).toBe("not reliable on this phone");
  });
  it("marks readings below 100 Hz approximate on a phone mic, and does not boost them", () => {
    expect(lines[1]!.value).toBe("-55.0 dBFS (Z, 1 s), approximate on a phone mic");
    expect(lines[3]!.value).toBe("-45.0 dBFS (Z, 1 s)");
  });
  it("shows -- with a reason for a missing reading", () => {
    expect(bandLines([1000], [Number.NaN])[0]!.value).toBe("-- (no reading)");
  });
});

describe("the words tile", () => {
  const base = { frame: frame(), decision: decision([]), level: 82, moment: "speaking" as const, boom: { deviationDb: 0, status: "good" as const }, toleranceDb: 3 };
  const reading = { sti: 0.52, word: "Mostly clear" as const, snrDb: 14.2, cause: "echo" as const };

  it("is only there while someone is speaking", () => {
    expect(tilesFor({ ...base, moment: "worship", clarity: { hasRoom: true, reading } })).toHaveLength(4);
    expect(tilesFor({ ...base, clarity: { hasRoom: true, reading } })).toHaveLength(5);
  });

  it("asks for the room check when there is none", () => {
    expect(tilesFor({ ...base, clarity: { hasRoom: false, reading: null } })[4]!.word).toBe("Do the room check to see this.");
  });

  it("gives the word, and the number for Show numbers", () => {
    const tile = tilesFor({ ...base, clarity: { hasRoom: true, reading } })[4]!;
    expect(tile.word).toBe("Mostly clear");
    expect(tile.state).toBe("off");
    expect(tile.engineer).toContain("STI 0.52");
  });
});

describe("while nothing is playing", () => {
  it("says Waiting for the music even for a room that is loud enough to look like something", () => {
    const a = answerFor({ frame: frame(), decision: decision([]), level: 70, moment: "worship", programPresent: false });
    expect(a.text).toBe("Waiting for the music.");
    expect(a.kind).toBe("waiting");
  });

  it("still puts a ring first", () => {
    const ringing = frame({ feedback: { timeSeconds: 30, status: "ringing", tones: [{ frequency: 2500, levelDb: -20, growthDbPerSecond: 6, ageSeconds: 1, state: "ringing" }] } });
    expect(answerFor({ frame: ringing, decision: decision([]), level: 40, moment: "silence-crowd", programPresent: false }).kind).toBe("feedback");
  });

  it("says Hold the phone still for a handled phone, and not Waiting", () => {
    const handled = frame({ guard: { confidence: 0.2, issues: ["handling"], levelDbfs: -60 } });
    expect(answerFor({ frame: handled, decision: decision([]), level: 40, moment: "silence-crowd", programPresent: false }).text).toBe("Hold the phone still.");
  });

  it("puts Nothing playing on every tile and gives no bar or verdict", () => {
    const tiles = tilesFor({ programPresent: false, frame: frame(), decision: decision([]), level: 95, moment: "speaking", boom: { deviationDb: 9, status: "high" }, toleranceDb: 3, clarity: { hasRoom: true, reading: null } });
    expect(tiles.map((t) => t.word)).toEqual(Array(5).fill("Nothing playing"));
    expect(tiles.every((t) => t.bar === null && t.state === "waiting")).toBe(true);
  });
});
