/**
 * The self-update check: on open, ask our own Cloudflare origin whether a newer web bundle
 * exists, and if so queue it (never applied mid-session). No Capgo account, no third party
 * server: the manifest and the bundle are our own files, fetched over HTTPS from a fixed,
 * known origin only. The checksum check is the plugin's own (it refuses and discards a
 * bundle that fails it); we add the origin check and the native-version gate ourselves,
 * before a byte of the bundle is ever requested.
 */

export interface UpdateManifest {
  version: string;
  url: string;
  checksum: string;
  minNativeVersion: string;
  /** Every file in the bundle with its sha256, for a per-file download that reuses unchanged files. */
  files?: UpdateFile[];
}

export interface UpdateFile {
  file_name: string;
  file_hash: string;
  download_url: string;
}

export interface BundleInfo {
  id: string;
  version: string;
  checksum: string;
}

export interface CurrentBundleResult {
  bundle: BundleInfo;
  native: string;
}

/** The slice of @capgo/capacitor-updater's API this module drives. */
export interface UpdaterLike {
  current(): Promise<CurrentBundleResult>;
  download(options: { url: string; version: string; checksum?: string; manifest?: UpdateFile[] }): Promise<BundleInfo>;
  next(options: { id: string }): Promise<BundleInfo>;
}

export interface ManifestFetcher {
  (url: string): Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
}

/** The slice of Capacitor's native HTTP plugin the manifest read uses. */
export interface NativeHttpLike {
  get(options: { url: string; headers?: Record<string, string>; responseType?: "json" }): Promise<{ status: number; data: unknown }>;
}

/** Reads the manifest through the phone's own HTTP stack instead of the WebView's fetch. The app
 * runs on https://localhost, so a WebView fetch to our origin is cross-origin and fails unless the
 * origin sends a CORS header; the native request is not subject to CORS at all, so an update can
 * never be lost to a missing header. */
export function nativeManifestFetcher(http: NativeHttpLike): ManifestFetcher {
  return async (url) => {
    const response = await http.get({ url, headers: { "Cache-Control": "no-cache" }, responseType: "json" });
    const ok = response.status >= 200 && response.status < 300;
    // Some Android versions hand JSON back as a string despite responseType. Parsed only when
    // asked for, so an error page's body never turns a plain HTTP failure into a parse error.
    const json = async (): Promise<unknown> => (typeof response.data === "string" ? (JSON.parse(response.data) as unknown) : response.data);
    return { ok, status: response.status, json };
  };
}

export type UpdateCheckResult =
  | { outcome: "deferred-listening" }
  | { outcome: "untrusted-origin" }
  | { outcome: "check-failed"; reason: string }
  | { outcome: "up-to-date"; version: string }
  | { outcome: "needs-native-update"; minNativeVersion: string; version: string }
  | { outcome: "download-failed"; reason: string }
  | { outcome: "update-queued"; version: string };

/** A newer version of @eti/web's own `YYYYMMDDHHmm-<sha>` scheme sorts later as a plain string,
 * since the date part is fixed-width and zero-padded; comparing the leading digit run numerically
 * is still correct for it and tolerates any other leading-digit scheme without parsing semver. */
export function isNewerVersion(candidate: string, current: string): boolean {
  const a = /^\d+/.exec(candidate)?.[0];
  const b = /^\d+/.exec(current)?.[0];
  if (a !== undefined && b !== undefined) {
    if (a.length === b.length) return a > b;
    return BigInt(a) > BigInt(b);
  }
  return candidate > current;
}

/** Compares only the numeric major.minor.patch part, same as the plugin's own `builtinMinimum`
 * gate, so a native version like "1.2.0-debug.483" is read as 1.2.0. A part that fails to parse
 * reads as 0, so "0.0.0-debug.1" against a minimum of "0.0.0" is never wrongly blocked. */
export function nativeSatisfies(native: string, minNativeVersion: string): boolean {
  const parts = (v: string): [number, number, number] => {
    // A release APK is named after its tag, so a leading v ("v1.0.0") is allowed.
    const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(v);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
  };
  const [an, bn, cn] = parts(native);
  const [am, bm, cm] = parts(minNativeVersion);
  if (an !== am) return an > am;
  if (bn !== bm) return bn > bm;
  return cn >= cm;
}

function isTrustedManifestUrl(url: string, trustedOrigin: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.origin === trustedOrigin;
  } catch {
    return false;
  }
}

function isFileList(value: unknown): value is UpdateFile[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((f) => {
      const e = f as Record<string, unknown> | null;
      return typeof e === "object" && e !== null && typeof e["file_name"] === "string" && typeof e["file_hash"] === "string" && typeof e["download_url"] === "string";
    })
  );
}

function isManifest(value: unknown): value is UpdateManifest {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v["version"] === "string" && typeof v["url"] === "string" && typeof v["checksum"] === "string" && typeof v["minNativeVersion"] === "string" && (v["files"] === undefined || isFileList(v["files"]));
}

export async function checkForUpdate(options: {
  manifestUrl: string;
  trustedOrigin: string;
  isListening: boolean;
  fetchManifest: ManifestFetcher;
  updater: UpdaterLike;
  /** The self-update version of the web code built into the APK. */
  builtinVersion?: string;
}): Promise<UpdateCheckResult> {
  const { manifestUrl, trustedOrigin, isListening, fetchManifest, updater, builtinVersion } = options;

  // No network call at all while a service is being listened to, not even to read the manifest.
  if (isListening) return { outcome: "deferred-listening" };

  if (!isTrustedManifestUrl(manifestUrl, trustedOrigin)) return { outcome: "untrusted-origin" };

  let manifest: UpdateManifest;
  try {
    const response = await fetchManifest(manifestUrl);
    if (!response.ok) return { outcome: "check-failed", reason: `manifest request failed: ${response.status}` };
    const body: unknown = await response.json();
    if (!isManifest(body)) return { outcome: "check-failed", reason: "manifest shape was unexpected" };
    manifest = body;
  } catch (error) {
    return { outcome: "check-failed", reason: error instanceof Error ? error.message : "manifest fetch threw" };
  }

  if (!isTrustedManifestUrl(manifest.url, trustedOrigin)) return { outcome: "untrusted-origin" };
  // Every per-file URL gets the same origin check as the zip: a manifest cannot point elsewhere.
  if (manifest.files?.some((f) => !isTrustedManifestUrl(f.download_url, trustedOrigin))) return { outcome: "untrusted-origin" };

  const { bundle, native } = await updater.current();
  // The plugin names the built-in code after the APK ("1.0.0-debug.12"), which every dated
  // version beats, so an APK built from newer code than production would be swapped for the
  // older production code on first open. Compare against the version baked in at build time.
  const installed = bundle.id === "builtin" && builtinVersion ? builtinVersion : bundle.version;
  if (!isNewerVersion(manifest.version, installed)) return { outcome: "up-to-date", version: installed };

  if (!nativeSatisfies(native, manifest.minNativeVersion)) {
    return { outcome: "needs-native-update", minNativeVersion: manifest.minNativeVersion, version: manifest.version };
  }

  let downloaded: BundleInfo;
  try {
    // With a file list, the updater fetches only files it does not already have; each file is
    // verified against its own hash. Without one, the whole zip is fetched and checked as before.
    downloaded = await updater.download(
      manifest.files
        ? { url: manifest.url, version: manifest.version, manifest: manifest.files }
        : { url: manifest.url, version: manifest.version, checksum: manifest.checksum },
    );
  } catch (error) {
    // A checksum mismatch or any other download problem: the plugin itself discards the bad
    // bundle and the app keeps running the one it had. Nothing more to undo here.
    return { outcome: "download-failed", reason: error instanceof Error ? error.message : "download threw" };
  }

  // Queued for the next app start/background, never applied mid-session.
  await updater.next({ id: downloaded.id });
  return { outcome: "update-queued", version: manifest.version };
}
