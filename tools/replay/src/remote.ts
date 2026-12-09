import { createWriteStream } from "node:fs";
import { mkdir, rename, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Fetch recorded services from the read-only recordings Worker (workers/recordings).
 *
 * No key lives here. The address comes from ETI_RECORDINGS_URL. The bearer token is
 * read from ETI_RECORDINGS_TOKEN if set (a developer's own machine); in the cloud
 * session the network proxy adds it to requests, so none is needed. Neither value
 * is ever written to a file.
 */

export interface RemoteObject {
  key: string;
  size: number;
  uploaded: string;
}

export interface RemoteOptions {
  baseUrl: string;
  token?: string | undefined;
  fetchFn?: typeof fetch;
}

function headers(options: RemoteOptions): Record<string, string> {
  return options.token ? { authorization: `Bearer ${options.token}` } : {};
}

function root(options: RemoteOptions): string {
  return options.baseUrl.replace(/\/+$/, "");
}

async function check(response: Response, what: string): Promise<Response> {
  if (response.ok || response.status === 206) return response;
  // Say what failed, never echo request headers.
  throw new Error(`${what} failed: ${response.status} ${response.statusText}`.trim());
}

export async function listRemote(options: RemoteOptions, prefix = ""): Promise<RemoteObject[]> {
  const fetchFn = options.fetchFn ?? fetch;
  const objects: RemoteObject[] = [];
  let cursor: string | null = null;
  do {
    const query = new URLSearchParams({ prefix, limit: "1000" });
    if (cursor) query.set("cursor", cursor);
    const response = await check(await fetchFn(`${root(options)}/list?${query}`, { headers: headers(options) }), "List");
    const page = (await response.json()) as { objects: RemoteObject[]; truncated: boolean; cursor: string | null };
    objects.push(...page.objects);
    cursor = page.truncated ? page.cursor : null;
  } while (cursor);
  return objects;
}

/**
 * Download one file to a folder, skipping it if a file of the same size is already
 * there. Written to a temporary name first, so a dropped connection never leaves a
 * half file that looks complete.
 */
export async function downloadRemote(
  options: RemoteOptions,
  key: string,
  directory: string,
): Promise<{ path: string; skipped: boolean }> {
  const fetchFn = options.fetchFn ?? fetch;
  await mkdir(directory, { recursive: true });
  const path = join(directory, basename(key));

  const head = await check(
    await fetchFn(`${root(options)}/file/${encodeURIComponent(key).replace(/%2F/g, "/")}`, { method: "HEAD", headers: headers(options) }),
    "Check",
  );
  const size = Number(head.headers.get("content-length"));
  const existing = await stat(path).catch(() => null);
  if (existing && existing.size === size) return { path, skipped: true };

  const response = await check(
    await fetchFn(`${root(options)}/file/${encodeURIComponent(key).replace(/%2F/g, "/")}`, { headers: headers(options) }),
    "Download",
  );
  if (!response.body) throw new Error("Download failed: empty response");
  const temporary = `${path}.part`;
  await pipeline(Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(temporary));
  const written = await stat(temporary);
  if (written.size !== size) throw new Error(`Download incomplete: got ${written.size} of ${size} bytes`);
  await rename(temporary, path);
  return { path, skipped: false };
}
