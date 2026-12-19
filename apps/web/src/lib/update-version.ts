/**
 * A lexicographically-sortable, human-readable version string for a self-update bundle: the commit's
 * UTC time to the second, a dash, the short commit. Seconds because on 19 Dec 2026 five pull requests
 * merged within one minute; every build got the same minute stamp, the newest could not be told
 * from the others, and a phone that had taken one of the earlier five stayed on it. Fourteen digits
 * still read as newer than the older twelve to phones on the old code, which compare the digit run
 * as a number when the lengths differ (isNewerVersion).
 */
export function versionString(date: Date, sha: string): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp =
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`;
  return `${stamp}-${sha.slice(0, 7)}`;
}
