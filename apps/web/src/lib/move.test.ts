import { describe, expect, it } from "vitest";
import { channelLine, controlLine, moveKind, signedAmount } from "./move";

describe("moveKind", () => {
  it("draws a fader for a level move, in the direction of the move", () => {
    expect(moveKind({ control: "channel.fader", action: "down" })).toBe("fader-down");
    expect(moveKind({ control: "main.fader", action: "up" })).toBe("fader-up");
    expect(moveKind({ control: "sub.level", action: "down" })).toBe("fader-down");
    expect(moveKind({ control: "channel.monitor_send", action: "down" })).toBe("fader-down");
  });
  it("draws a knob for gain and EQ, turned the way the fix asks", () => {
    expect(moveKind({ control: "channel.gain", action: "down" })).toBe("knob-down");
    expect(moveKind({ control: "channel.eq", action: "cut" })).toBe("knob-down");
    expect(moveKind({ control: "main.geq", action: "cut" })).toBe("knob-down");
    expect(moveKind({ control: "channel.eq", action: "boost" })).toBe("knob-up");
  });
  it("draws a button for switching something on, and nothing for physical fixes", () => {
    expect(moveKind({ control: "channel.lowcut", action: "turn_on" })).toBe("button");
    expect(moveKind({ control: "channel.mute", action: "mute" })).toBe("button");
    expect(moveKind({ control: "physical.mic_position", action: "move_closer" })).toBeNull();
    expect(moveKind({ control: "physical.cable", action: "check" })).toBeNull();
  });
});

describe("channelLine", () => {
  it("names a numbered channel and leaves an unnumbered one out", () => {
    expect(channelLine({ n: 7, role: "keys", name: "Keyboard" })).toBe("Channel 7");
    expect(channelLine({ n: 0, role: "keys", name: "Keyboard" })).toBeNull();
    expect(channelLine(null)).toBeNull();
  });
});

describe("signedAmount", () => {
  // The bug this catches: the card showed "+3 dB" beside "Bring the keyboard down a little."
  it("puts a minus on a step down and a plus on a step up", () => {
    expect(signedAmount({ action: "down" }, 3)).toBe("-3 dB");
    expect(signedAmount({ action: "cut" }, 4)).toBe("-4 dB");
    expect(signedAmount({ action: "up" }, 2)).toBe("+2 dB");
    expect(signedAmount({ action: "boost" }, 3)).toBe("+3 dB");
  });
  it("shows no amount when there is none or the move has no direction", () => {
    expect(signedAmount({ action: "down" }, null)).toBeNull();
    expect(signedAmount({ action: "mute" }, 3)).toBeNull();
  });
});

describe("controlLine", () => {
  const ch = { n: 7, role: "keys", name: "Keyboard" };
  it("drops the channel the card already names and keeps the control", () => {
    expect(controlLine("Channel 7, Keyboard: the fader.", ch)).toBe("The fader.");
  });
  it("keeps the words whole when they name something else", () => {
    expect(controlLine("Main mix: the fader.", ch)).toBe("Main mix: the fader.");
    expect(controlLine("The fader.", ch)).toBe("The fader.");
    expect(controlLine("Channel 7, Keyboard: the fader.", null)).toBe("Channel 7, Keyboard: the fader.");
  });
});
