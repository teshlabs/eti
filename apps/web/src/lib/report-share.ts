import { formatClock, formatDuration, type ServiceReport } from "@eti/engine";
import { reportToPdf } from "./report-pdf";

/** The report as plain text, for a message to the head of media. Same facts as the screen, in the same words. */
export function reportText(report: ServiceReport, churchName: string): string {
  const date = new Date(report.startedAt).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const lines = [`${churchName}: ${report.headline}`, `${date} · ${formatDuration(report.durationSeconds)}`, "", report.summary, ""];
  lines.push(report.stats.map((s) => `${s.label}: ${s.value}`).join(" · "), report.loudestSentence, report.ears.sentence);
  if (report.fixes.length > 0) {
    lines.push("", "What was fixed");
    for (const f of report.fixes) lines.push(`${formatClock(f.t)}  ${f.what}  ${f.result}`);
  }
  if (report.nextSunday.length > 0) {
    lines.push("", "For next Sunday");
    report.nextSunday.forEach((n, i) => lines.push(`${i + 1}. ${n}`));
  }
  return lines.join("\n");
}

export function pdfName(report: ServiceReport): string {
  return `eti-service-${new Date(report.startedAt).toISOString().slice(0, 10)}.pdf`;
}

export interface ShareTargets {
  navigator: {
    share?: (data: { title?: string; text?: string; files?: File[] }) => Promise<void>;
    canShare?: (data: { files?: File[] }) => boolean;
    clipboard?: { writeText(text: string): Promise<void> };
  };
  /** Starts a download of the file in the browser. */
  download: (blob: Blob, name: string) => void;
}

export type ShareResult = "shared" | "copied" | "downloaded" | "cancelled";

/**
 * Sends the report. The share sheet is used when the phone has one (with the PDF attached when it
 * can take files); otherwise the text is copied; otherwise the PDF is downloaded. A person
 * dismissing the share sheet is not an error.
 */
export async function shareReport(report: ServiceReport, churchName: string, t: ShareTargets): Promise<ShareResult> {
  const text = reportText(report, churchName);
  const title = `${churchName}: ${report.headline}`;
  const file = new File([reportToPdf(report, churchName) as BlobPart], pdfName(report), { type: "application/pdf" });
  if (t.navigator.share) {
    try {
      const withFile = t.navigator.canShare?.({ files: [file] }) === true;
      await t.navigator.share(withFile ? { title, text, files: [file] } : { title, text });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      // Any other failure falls through to the next way of getting the report out.
    }
  }
  if (t.navigator.clipboard) {
    try {
      await t.navigator.clipboard.writeText(text);
      return "copied";
    } catch {
      // Fall through to the download.
    }
  }
  t.download(file, file.name);
  return "downloaded";
}

export function savePdf(report: ServiceReport, churchName: string, download: ShareTargets["download"]): void {
  const bytes = reportToPdf(report, churchName);
  download(new Blob([bytes as BlobPart], { type: "application/pdf" }), pdfName(report));
}

export function browserDownload(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
