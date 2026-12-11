import { describe, expect, it } from "vitest";
import { audienceWord, mainSpeakersPhrase, momentButtonLabel, momentWord } from "./venue";

describe("words for the kind of place", () => {
  it("says congregation in a church, audience in a hall and room in a studio", () => {
    expect(audienceWord("church")).toBe("the congregation");
    expect(audienceWord("hall")).toBe("the audience");
    expect(audienceWord("studio")).toBe("the room");
  });
  it("calls worship and praise slow and upbeat songs outside a church, and leaves speaking alone", () => {
    expect(momentWord("worship", "church")).toBe("Worship");
    expect(momentWord("worship", "hall")).toBe("Slow songs");
    expect(momentWord("praise", "studio")).toBe("Upbeat songs");
    expect(momentWord("speaking", "hall")).toBe("Speaking");
    expect(momentButtonLabel("praise", "hall")).toBe("Upbeat songs");
  });
  it("uses the church's own word for the main speakers", () => {
    expect(mainSpeakersPhrase("Main")).toBe("the main speakers");
    expect(mainSpeakersPhrase("House")).toBe("the House speakers");
    expect(mainSpeakersPhrase("FOH")).toBe("the FOH speakers");
  });
});
