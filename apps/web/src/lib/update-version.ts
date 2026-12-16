/** A lexicographically-sortable, human-readable version string for a self-update bundle. */
export function versionString(date: Date, sha: string): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp =
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}`;
  return `${stamp}-${sha.slice(0, 7)}`;
}
