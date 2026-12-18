import { browserDownload, type ShareTargets } from "./report-share";

export type ShareTextResult = "shared" | "copied" | "downloaded" | "cancelled";

/** Shares a JSON text: the phone's share sheet first, then the clipboard, then a downloaded file. */
export async function shareText(text: string, title: string, fileName: string, t: Pick<ShareTargets, "navigator"> & { download?: ShareTargets["download"] }): Promise<ShareTextResult> {
  if (t.navigator.share) {
    try {
      await t.navigator.share({ title, text });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }
  try {
    await t.navigator.clipboard?.writeText(text);
    if (t.navigator.clipboard) return "copied";
  } catch {
    // Fall through to the download.
  }
  (t.download ?? browserDownload)(new Blob([text], { type: "application/json" }), fileName);
  return "downloaded";
}
