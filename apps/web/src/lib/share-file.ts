import { Capacitor } from "@capacitor/core";
import { browserDownload } from "./report-share";

/**
 * Gets one file off the phone: a recording part, a service report, a log. Whatever the person picks
 * in the share sheet receives it (Google Drive, Files, WhatsApp, email), so recordings reach Daniel's
 * bench without any storage account of Etí's own (R2 asked for a card on file and was dropped).
 *
 * - In the Android app: the file is written to the app's cache folder in pieces, then handed to
 *   Android's share sheet. A web view has no share sheet for files and ignores download links.
 * - In a browser that can share files (Chrome on Android): the share sheet, with the file attached.
 * - Anywhere else: a normal download.
 */

export type ShareFileResult = "shared" | "downloaded" | "cancelled";

/** The parts of @capacitor/filesystem and @capacitor/share used here, so tests can stand in for them. */
export interface NativeFiles {
  clear(folder: string): Promise<void>;
  write(path: string, base64: string, append: boolean): Promise<void>;
  uri(path: string): Promise<string>;
  share(title: string, uri: string): Promise<void>;
}

export interface ShareFileDeps {
  native: NativeFiles | null;
  navigator: { share?: (data: { title?: string; files?: File[] }) => Promise<void>; canShare?: (data: { files?: File[] }) => boolean };
  download: (blob: Blob, name: string) => void;
}

/** Bytes per piece written through the native bridge: a multiple of 3, so each piece is whole base64. */
export const PIECE_BYTES = 3 * 256 * 1024;
const FOLDER = "eti-share";

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  // In runs, because String.fromCharCode with very many arguments overflows the call stack.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const cancelled = (error: unknown): boolean =>
  (error instanceof DOMException && error.name === "AbortError") || (error instanceof Error && /cancel/i.test(error.message));

export async function shareFile(blob: Blob, name: string, title: string, deps: ShareFileDeps): Promise<ShareFileResult> {
  if (deps.native) {
    const path = `${FOLDER}/${name}`;
    // One shared file at a time: the last one is cleared first, so a 170 MB part never piles up.
    await deps.native.clear(FOLDER).catch(() => undefined);
    // At least one write, so even an empty file exists to share.
    let start = 0;
    do {
      const piece = new Uint8Array(await blob.slice(start, start + PIECE_BYTES).arrayBuffer());
      await deps.native.write(path, toBase64(piece), start > 0);
      start += PIECE_BYTES;
    } while (start < blob.size);
    try {
      await deps.native.share(title, await deps.native.uri(path));
      return "shared";
    } catch (error) {
      if (cancelled(error)) return "cancelled";
      throw error;
    }
  }
  const file = new File([blob], name, { type: blob.type || "application/octet-stream" });
  if (deps.navigator.share && deps.navigator.canShare?.({ files: [file] }) === true) {
    try {
      await deps.navigator.share({ title, files: [file] });
      return "shared";
    } catch (error) {
      if (cancelled(error)) return "cancelled";
      // A share sheet that refuses this file (too large for the target) falls back to a download.
    }
  }
  deps.download(blob, name);
  return "downloaded";
}

/** The Android app's file sharing, or null in a browser or on an APK without the plugins. */
export function nativeFiles(platform: { isNativePlatform(): boolean; isPluginAvailable(name: string): boolean } = Capacitor): NativeFiles | null {
  if (!platform.isNativePlatform() || !platform.isPluginAvailable("Filesystem") || !platform.isPluginAvailable("Share")) return null;
  // Loaded only when used, so neither plugin weighs on the first paint.
  const load = async () => ({ ...(await import("@capacitor/filesystem")), ...(await import("@capacitor/share")) });
  return {
    async clear(folder) {
      const { Filesystem, Directory } = await load();
      await Filesystem.rmdir({ path: folder, directory: Directory.Cache, recursive: true });
    },
    async write(path, base64, append) {
      const { Filesystem, Directory } = await load();
      // With no encoding given, the plugin decodes the base64 and writes the bytes.
      if (append) await Filesystem.appendFile({ path, data: base64, directory: Directory.Cache });
      else await Filesystem.writeFile({ path, data: base64, directory: Directory.Cache, recursive: true });
    },
    async uri(path) {
      const { Filesystem, Directory } = await load();
      return (await Filesystem.getUri({ path, directory: Directory.Cache })).uri;
    },
    async share(title, uri) {
      const { Share } = await load();
      await Share.share({ title, files: [uri] });
    },
  };
}

/**
 * Saves a file where the person can reach it: a download in a browser, and in the Android app the
 * share sheet (a web view ignores download links, so "Save" there did nothing before).
 */
export function saveFile(blob: Blob, name: string, deps: { native: NativeFiles | null; download: (blob: Blob, name: string) => void } = { native: nativeFiles(), download: browserDownload }): void {
  if (!deps.native) {
    deps.download(blob, name);
    return;
  }
  // A failure here has nowhere useful to go: the caller has already said the file is on its way.
  void shareFile(blob, name, name, { native: deps.native, navigator: {}, download: deps.download }).catch(() => undefined);
}
