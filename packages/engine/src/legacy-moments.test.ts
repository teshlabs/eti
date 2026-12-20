import { describe, expect, it } from "vitest";
import { emptySnapshot } from "./service-log";
import { upgradeMoment, upgradeReport, upgradeSnapshot } from "./legacy-moments";
import type { ServiceReport } from "./report";

describe("services saved before the Speaking moment", () => {
  it("maps sermon and announcements to speaking and leaves other moments alone", () => {
    expect(upgradeMoment("sermon")).toBe("speaking");
    expect(upgradeMoment("announcements")).toBe("speaking");
    expect(upgradeMoment("worship")).toBe("worship");
    expect(upgradeMoment(null)).toBeNull();
  });

  it("merges sermon then notices into one stretch and adds up the loud seconds", () => {
    const snap = emptySnapshot(0);
    const old = { ...snap, segments: [{ moment: "worship", from: 0, to: 10 }, { moment: "sermon", from: 10, to: 30 }, { moment: "announcements", from: 30, to: 40 }], tooLoudByMoment: { sermon: 5, announcements: 7, worship: 1 } } as unknown as typeof snap;
    const up = upgradeSnapshot(old);
    expect(up.segments).toEqual([{ moment: "worship", from: 0, to: 10 }, { moment: "speaking", from: 10, to: 40 }]);
    expect(up.tooLoudByMoment).toEqual({ speaking: 12, worship: 1 });
  });

  it("shows the word Speaking on an old report", () => {
    const old = { segments: [{ moment: "sermon", label: "Sermon", from: 0, to: 5, range: null }, { moment: "announcements", label: "Notices", from: 5, to: 9, range: null }] } as unknown as ServiceReport;
    const up = upgradeReport(old);
    expect(up.segments.map((s) => s.label)).toEqual(["Speaking"]);
    expect(up.segments[0]?.to).toBe(9);
  });

  it("reads a saved Offering as Praise, and joins it to the praise next to it", () => {
    expect(upgradeMoment("offering")).toBe("praise");
    const snap = emptySnapshot(0);
    const old = { ...snap, segments: [{ moment: "praise", from: 0, to: 10 }, { moment: "offering", from: 10, to: 20 }, { moment: "speaking", from: 20, to: 30 }], tooLoudByMoment: { offering: 3, praise: 2 } } as unknown as typeof snap;
    const up = upgradeSnapshot(old);
    expect(up.segments).toEqual([{ moment: "praise", from: 0, to: 20 }, { moment: "speaking", from: 20, to: 30 }]);
    expect(up.tooLoudByMoment).toEqual({ praise: 5 });
    const report = { segments: [{ moment: "offering", label: "Offering", from: 0, to: 5, range: null }] } as unknown as ServiceReport;
    expect(upgradeReport(report).segments.map((s) => s.label)).toEqual(["Praise"]);
  });
});
