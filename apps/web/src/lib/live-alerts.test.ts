import { describe, expect, it } from "vitest";
import { liveAlerts, QUIET_LIVE, type LiveAlertState } from "./live-alerts";

const at = (over: Partial<LiveAlertState>): LiveAlertState => ({ ...QUIET_LIVE, ...over });

describe("liveAlerts", () => {
  it("raises feedback once, urgently, with the ringing pitch", () => {
    const [event] = liveAlerts(QUIET_LIVE, at({ feedback: true, ringHz: 2480 }));
    expect(event).toMatchObject({ kind: "feedback", level: "urgent" });
    expect(event?.body).toContain("2.5 kHz");
    expect(liveAlerts(at({ feedback: true, ringHz: 2480 }), at({ feedback: true, ringHz: 2500 }))).toEqual([]);
  });

  it("treats listening stopping, a lost microphone and silence as urgent", () => {
    for (const notice of ["restart-failed", "mic-off", "silent"]) {
      expect(liveAlerts(QUIET_LIVE, at({ notice }))[0]?.level).toBe("urgent");
    }
  });

  it("leaves other notices to the screen", () => {
    expect(liveAlerts(QUIET_LIVE, at({ notice: "hold-still" }))).toEqual([]);
  });

  it("asks for attention when a fix made it worse", () => {
    expect(liveAlerts(QUIET_LIVE, at({ worse: true }))[0]).toMatchObject({ kind: "worse", level: "attention" });
  });

  it("nudges for a new tip, but not when a tip goes away or feedback is ringing", () => {
    expect(liveAlerts(QUIET_LIVE, at({ topTip: "vocal-thin" }))[0]?.level).toBe("nudge");
    expect(liveAlerts(at({ topTip: "vocal-thin" }), QUIET_LIVE)).toEqual([]);
    expect(liveAlerts(QUIET_LIVE, at({ topTip: "feedback", feedback: true })).map((e) => e.kind)).toEqual(["feedback"]);
  });
});
