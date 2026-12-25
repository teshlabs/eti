import { describe, expect, it } from "vitest";
import { buildReport, createServiceLog, type LogEntry } from "@eti/engine";
import { reportToPdf } from "./report-pdf";

function sampleReport(fixCount = 2, seconds = 1800) {
  const log = createServiceLog(Date.UTC(2026, 11, 6, 9, 0));
  for (let t = 0; t < seconds; t++) log.push({ t, splA: t > 600 && t < 700 ? 97 : 80, moment: t < 900 ? "worship" : "speaking", ringing: t === 500, ringHz: 2500, dose: 0.2, activeProblems: t < 400 ? ["low-end-too-heavy"] : [] });
  const fixes: LogEntry[] = [];
  for (let i = 0; i < fixCount; i++) {
    fixes.push({ timeSeconds: 30 + i * 100, kind: "done", problemId: "low-end-too-heavy", text: `Turn the sub down (${i}) with a (bracket) and a back\\slash.` });
    fixes.push({ timeSeconds: 50 + i * 100, kind: "result", problemId: "low-end-too-heavy", text: "x", result: "helped" });
  }
  log.syncFixes(fixes);
  return buildReport(log.snapshot());
}

const text = (bytes: Uint8Array): string => Array.from(bytes, (b) => String.fromCharCode(b)).join("");

describe("report PDF", () => {
  it("is a well-formed PDF with a cross-reference table that points at every object", () => {
    const pdf = text(reportToPdf(sampleReport(), "Main hall"));
    expect(pdf.startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
    const startxref = Number(/startxref\n(\d+)\n/.exec(pdf)?.[1]);
    expect(pdf.slice(startxref, startxref + 4)).toBe("xref");
    const size = Number(/\/Size (\d+)/.exec(pdf)?.[1]);
    const entries = [...pdf.slice(startxref).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    expect(entries).toHaveLength(size - 1);
    entries.forEach((offset, i) => expect(pdf.slice(offset, offset + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });

  it("declares stream lengths that match the stream", () => {
    const pdf = text(reportToPdf(sampleReport(), "Main hall"));
    for (const m of pdf.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)endstream/g)) expect((m[2] as string).length).toBe(Number(m[1]));
  });

  it("carries the headline, the numbers and next Sunday's list", () => {
    const report = sampleReport();
    const pdf = text(reportToPdf(report, "Main hall"));
    expect(pdf).toContain(`(${report.headline})`);
    expect(pdf).toContain("(Main hall - service report)");
    for (const s of report.stats) expect(pdf).toContain(`(${s.value})`);
    expect(pdf).toContain("For next Sunday");
    expect(pdf).toContain("near 2.5 kHz");
  });

  it("escapes brackets and backslashes in text", () => {
    const pdf = text(reportToPdf(sampleReport(), "Main hall"));
    expect(pdf).toContain("\\(bracket\\)");
    expect(pdf).toContain("back\\\\slash");
  });

  it("goes onto more pages when there is a lot to say", () => {
    const pdf = text(reportToPdf(sampleReport(40), "Main hall"));
    expect(Number(/\/Count (\d+)/.exec(pdf)?.[1])).toBeGreaterThan(1);
  });

  it("keeps every byte inside Latin-1 so each character is one byte", () => {
    const bytes = reportToPdf(sampleReport(), "Etí — 中");
    expect(bytes.length).toBe(text(bytes).length);
    expect(text(bytes)).toContain("(Et\xed - ? - service report)");
  });

  it("makes a short report for a service with no levels", () => {
    const log = createServiceLog(0);
    for (let t = 0; t < 120; t++) log.push({ t, splA: null, moment: null, ringing: false, ringHz: null, dose: 0, activeProblems: [] });
    const pdf = text(reportToPdf(buildReport(log.snapshot()), "Main hall"));
    expect(pdf).toContain("not calibrated");
  });
});
