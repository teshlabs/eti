import { describe, expect, it } from "vitest";
import { channelLine, moveKind } from "./move";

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
