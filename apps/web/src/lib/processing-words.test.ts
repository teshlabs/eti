import { describe, expect, it } from "vitest";
import { describeCapture } from "./capture";
import { describeNative, parseProcessing } from "./native-pcm";
import { processingSentence, stageText } from "./processing-words";

describe("parseProcessing", () => {
  it("reads the phone's three answers", () => {
    expect(parseProcessing("aec:none;ns:off;agc:on")).toEqual({ aec: "off", ns: "off", agc: "on" });
  });
  it("keeps an answer it does not know as unknown", () => {
    expect(parseProcessing("aec:unknown;ns:maybe;agc:off")).toEqual({ aec: "unknown", ns: "unknown", agc: "off" });
  });
  it("returns null for an empty or foreign report", () => {
    expect(parseProcessing("")).toBeNull();
    expect(parseProcessing("x:1")).toBeNull();
  });
});

describe("describeNative", () => {
  it("trusts the phone's own answer over the source name", () => {
    const r = describeNative("voice-recognition", 48000, "aec:none;ns:off;agc:off");
    expect(r.processingOff).toBe(true);
    expect(r.basis).toBe("phone");
  });
  it("calls processing on when the phone kept an effect on", () => {
    expect(describeNative("unprocessed", 48000, "aec:off;ns:on;agc:off").processingOff).toBe(false);
  });
  it("without an answer, uses Android's rules for the voice recognition source", () => {
    const r = describeNative("voice-recognition", 48000);
    expect([r.echoCancellation, r.noiseSuppression, r.autoGainControl]).toEqual(["unknown", "off", "off"]);
    expect(r.processingOff).toBeNull();
    expect(r.basis).toBe("android-rules");
  });
});

describe("processingSentence", () => {
  it("never says browser inside the app", () => {
    // The bug: the Android app said "This browser does not say what it applied."
    const reports = [
      describeNative("voice-recognition", 48000),
      describeNative("mic", 48000),
      describeNative("unprocessed", 48000),
      describeNative("voice-recognition", 48000, "aec:on;ns:off;agc:off"),
      describeNative("voice-recognition", 48000, "aec:unknown;ns:off;agc:off"),
    ];
    for (const r of reports) expect(processingSentence(r)).not.toMatch(/browser/i);
  });

  it("says plainly when the phone adds nothing", () => {
    expect(processingSentence(describeNative("voice-recognition", 48000, "aec:none;ns:none;agc:off"))).toBe("No. This phone adds no processing to Etí's microphone.");
  });

  it("names what the phone kept on", () => {
    expect(processingSentence(describeNative("mic", 48000, "aec:on;ns:off;agc:on"))).toBe(
      "Yes. This phone kept echo cancellation and auto gain on after Etí asked it to stop, so Etí will be less sure.",
    );
  });

  it("says the rule and the one stage it cannot vouch for", () => {
    expect(processingSentence(describeNative("voice-recognition", 48000))).toContain("does not say about echo cancellation");
  });

  it("still names the browser on the web", () => {
    const r = describeCapture({}, 48000);
    expect(processingSentence(r)).toBe("Not sure. This browser does not say what it applied.");
  });
});

describe("stageText", () => {
  it("says where an off came from when it is Android's rule, not the phone's word", () => {
    const r = describeNative("voice-recognition", 48000);
    expect(stageText(r, "noiseSuppression")).toBe("Off by Android's rules");
    expect(stageText(r, "echoCancellation")).toBe("Not reported");
  });
});
