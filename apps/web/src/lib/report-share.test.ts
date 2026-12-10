import { describe, expect, it } from "vitest";
import { buildReport, createServiceLog } from "@eti/engine";
import { pdfName, reportText, savePdf, shareReport, type ShareTargets } from "./report-share";

function report() {
  const log = createServiceLog(Date.UTC(2026, 11, 6, 9, 0));
  for (let t = 0; t < 300; t++) log.push({ t, splA: 76, moment: "speaking", ringing: t === 100, ringHz: 2500, dose: 0.1, activeProblems: [] });
  log.syncFixes([{ timeSeconds: 20, kind: "done", problemId: "x", text: "Turn the sub down." }, { timeSeconds: 40, kind: "result", problemId: "x", text: "x", result: "helped" }]);
  return buildReport(log.snapshot());
}

function targets(over: Partial<ShareTargets["navigator"]> = {}) {
  const downloads: string[] = [];
  const t: ShareTargets = { navigator: over, download: (_b, name) => void downloads.push(name) };
  return { t, downloads };
}

describe("report text", () => {
  it("says what the screen says, with the fixes and next Sunday's list", () => {
    const text = reportText(report(), "Main hall");
    expect(text).toContain("Main hall: A good service");
    expect(text).toContain("Fixes that helped: 1 of 1");
    expect(text).toContain("Turn the sub down.  Helped");
    expect(text).toMatch(/For next Sunday\n1\. Something rang near 2\.5 kHz/);
  });

  it("names the file after the date", () => {
    expect(pdfName(report())).toBe("eti-service-2026-12-06.pdf");
  });
});

describe("sharing", () => {
  it("uses the share sheet and attaches the PDF when the phone can take files", async () => {
    let sent: { files?: File[] } | null = null;
    const { t } = targets({ share: async (d) => void (sent = d), canShare: () => true });
    expect(await shareReport(report(), "Main hall", t)).toBe("shared");
    expect(sent!.files?.[0]?.type).toBe("application/pdf");
  });

  it("shares the text alone when the phone cannot take files", async () => {
    let sent: { files?: File[]; text?: string } | null = null;
    const { t } = targets({ share: async (d) => void (sent = d), canShare: () => false });
    await shareReport(report(), "Main hall", t);
    expect(sent!.files).toBeUndefined();
    expect(sent!.text).toContain("Main hall");
  });

  it("treats closing the share sheet as nothing happened", async () => {
    const { t, downloads } = targets({ share: async () => { throw new DOMException("closed", "AbortError"); } });
    expect(await shareReport(report(), "Main hall", t)).toBe("cancelled");
    expect(downloads).toEqual([]);
  });

  it("copies the text when there is no share sheet", async () => {
    let copied = "";
    const { t } = targets({ clipboard: { writeText: async (s) => void (copied = s) } });
    expect(await shareReport(report(), "Main hall", t)).toBe("copied");
    expect(copied).toContain("A good service");
  });

  it("downloads the PDF when nothing else works", async () => {
    const { t, downloads } = targets({ clipboard: { writeText: async () => { throw new Error("blocked"); } } });
    expect(await shareReport(report(), "Main hall", t)).toBe("downloaded");
    expect(downloads).toEqual(["eti-service-2026-12-06.pdf"]);
  });

  it("saves a PDF by download", () => {
    const names: string[] = [];
    savePdf(report(), "Main hall", (_b, n) => void names.push(n));
    expect(names).toEqual(["eti-service-2026-12-06.pdf"]);
  });
});
