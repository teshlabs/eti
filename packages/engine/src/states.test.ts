import { describe, expect, it } from "vitest";
import { advicePaused, liveNotices, splitNotices, type StateId, type StateInput } from "./states";

const fine: StateInput = {
  micPermission: "granted",
  watchdog: "running",
  visible: true,
  online: true,
  guardIssues: [],
  guardConfidence: 1,
  moment: "speaking",
  momentConfirmed: true,
  coolingDown: false,
  worseUndo: null,
  battery: { level: 0.8, charging: false },
  hot: false,
};

const ids = (over: Partial<StateInput>): StateId[] => liveNotices({ ...fine, ...over }).map((n) => n.id);

describe("failure states", () => {
  it("shows nothing when everything is fine", () => {
    expect(liveNotices(fine)).toEqual([]);
  });

  it("mic permission off asks to allow the microphone", () => {
    const n = liveNotices({ ...fine, micPermission: "denied" })[0];
    expect(n?.title).toBe("Can't hear the room");
    expect(n?.action?.label).toBe("Allow microphone");
    expect(n?.urgent).toBe(true);
  });

  // Daniel, 18 Dec 2026: holding the phone is normal; only a knock or a covered mic pauses readings.
  it("a phone that was knocked or is covered says check the phone and pauses readings", () => {
    for (const issue of ["handling", "covered"] as const) {
      const list = liveNotices({ ...fine, guardIssues: [issue], guardConfidence: 0.2 });
      expect(list[0]?.title).toBe("Check the phone");
      expect(list[0]?.body).toMatch(/Holding the phone is fine/);
      expect(advicePaused(list)).toBe(true);
    }
  });

  it("a room too loud for the phone says so and pauses balance advice", () => {
    const list = liveNotices({ ...fine, guardIssues: ["clipping"], guardConfidence: 0.3 });
    expect(list[0]?.title).toBe("Too loud to measure exactly");
    expect(list[0]?.body).toMatch(/over 100 dB/);
    expect(advicePaused(list)).toBe(true);
  });

  it("silence or crowd noise waits for the music, but only once the moment is confirmed", () => {
    expect(ids({ moment: "silence-crowd", momentConfirmed: true })).toEqual(["waiting-for-music"]);
    expect(ids({ moment: "silence-crowd", momentConfirmed: false })).toEqual([]);
    expect(ids({ moment: "prayer" })).toEqual([]);
  });

  it("no internet is a note and never hides the verdict", () => {
    const list = liveNotices({ ...fine, online: false });
    expect(list.map((n) => n.title)).toEqual(["Offline"]);
    expect(splitNotices(list).primary).toBeNull();
    expect(advicePaused(list)).toBe(false);
  });

  it("a backgrounded app or a call says paused", () => {
    expect(ids({ visible: false })).toEqual(["paused"]);
  });

  it("low battery or a hot phone says saving battery, and a charging phone does not", () => {
    expect(ids({ battery: { level: 0.1, charging: false } })).toEqual(["saving-battery"]);
    expect(ids({ battery: { level: 0.1, charging: true } })).toEqual([]);
    expect(ids({ hot: true })).toEqual(["saving-battery"]);
    expect(ids({ battery: null })).toEqual([]);
  });

  it("a big change in the sound says settling", () => {
    expect(ids({ coolingDown: true })).toEqual(["settling"]);
  });

  it("a fix that made things worse says how to put it back", () => {
    const n = liveNotices({ ...fine, worseUndo: "Put channel 7 back where it was." })[0];
    expect(n?.title).toBe("That didn't help");
    expect(n?.body).toBe("Put channel 7 back where it was. The app will try something else.");
    expect(n?.action?.label).toBe("Done, I put it back");
  });

  it("an unclear listening says not sure and never guesses", () => {
    expect(liveNotices({ ...fine, guardConfidence: 0.3 })[0]?.title).toBe("Etí is not sure right now");
    // A specific cause is named instead of the general one.
    expect(ids({ guardConfidence: 0.2, guardIssues: ["handling"] })).not.toContain("not-sure");
  });

  it("a microphone that gives no sound is told apart from a quiet room", () => {
    expect(liveNotices({ ...fine, guardIssues: ["silent"], guardConfidence: 0 })[0]?.title).toBe("Can't hear anything");
  });

  it("a restart is shown while it happens, and a failed restart asks for a retry", () => {
    expect(ids({ watchdog: "restarting" })).toEqual(["restarting"]);
    const failed = liveNotices({ ...fine, watchdog: "gave-up" })[0];
    expect(failed?.action?.label).toBe("Try again");
    expect(failed?.body).toMatch(/saved/);
  });

  it("puts the most important one first and keeps the rest as notes", () => {
    const list = liveNotices({ ...fine, micPermission: "denied", online: false, battery: { level: 0.05, charging: false }, coolingDown: true });
    const { primary, notes } = splitNotices(list);
    expect(primary?.id).toBe("mic-off");
    expect(notes.map((n) => n.id)).toEqual(["settling", "saving-battery", "offline"]);
  });

  it("uses the approved wording for the body of each state in the design", () => {
    const all = liveNotices({ ...fine, micPermission: "denied", visible: false, online: false, coolingDown: true, battery: { level: 0.05, charging: false }, guardIssues: ["covered", "clipping"], guardConfidence: 0.2, moment: "silence-crowd" });
    const body = (id: StateId): string => all.find((n) => n.id === id)?.body ?? "";
    expect(body("mic-off")).toBe("Allow the microphone so the app can listen.");
    expect(body("paused")).toBe("Listening stops during a call and picks up when you come back. Nothing is lost.");
    expect(body("offline")).toBe("Meters, the feedback watch and the main tips still work. Longer advice comes back when you are online.");
    expect(body("saving-battery")).toBe("The screen is dimmed and listening continues. Plug in if you can.");
    expect(body("settling")).toBe("Something changed a lot. Tips wait 20 seconds so they do not chase the moment.");
    expect(body("waiting-for-music")).toBe("Nothing to judge right now. Tips come back when the band or a mic is in use.");
  });
});
