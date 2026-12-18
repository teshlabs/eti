/**
 * Small, honest facts about the self-update system, shown in About: when it last checked, and
 * what happened. Nothing here talks to the network; it only persists and describes a timestamp
 * and turns a self-update.ts outcome into a plain sentence.
 */

import type { UpdateCheckResult } from "./self-update";

const LAST_CHECKED_KEY = "eti.update.lastChecked";

export interface SimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readLastChecked(storage: SimpleStorage): string | null {
  try {
    return storage.getItem(LAST_CHECKED_KEY);
  } catch {
    return null;
  }
}

export function writeLastChecked(storage: SimpleStorage, iso: string): void {
  try {
    storage.setItem(LAST_CHECKED_KEY, iso);
  } catch {
    // Not knowing when it last checked is not a reason to stop checking.
  }
}

/** Phones keep an app alive in the background for days, so a check only on a cold start could
 * leave a fix waiting a week. Checking on every return to the app as well, at most once per gap,
 * gets a pushed change to the phone the next time it is opened without a check on every glance. */
export const RESUME_CHECK_GAP_MINUTES = 5;

export function shouldCheckOnResume(lastCheckedIso: string | null, now: Date, gapMinutes = RESUME_CHECK_GAP_MINUTES): boolean {
  if (!lastCheckedIso) return true;
  const then = new Date(lastCheckedIso).getTime();
  if (Number.isNaN(then)) return true;
  return now.getTime() - then >= gapMinutes * 60_000;
}

export function describeLastChecked(lastCheckedIso: string | null, now: Date): string {
  if (!lastCheckedIso) return "Never";
  const then = new Date(lastCheckedIso);
  if (Number.isNaN(then.getTime())) return "Never";
  const minutes = Math.round((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

export function describeOutcome(result: UpdateCheckResult): string {
  switch (result.outcome) {
    case "deferred-listening":
      return "Skipped: a service is being listened to.";
    case "untrusted-origin":
      return "Could not check: the update address was not trusted.";
    case "check-failed":
      return "Could not check for an update just now.";
    case "up-to-date":
      return "Up to date";
    case "needs-native-update":
      return `Needs a new install (version ${result.minNativeVersion} or later). Install the latest APK to get it.`;
    case "download-failed":
      return "An update was found but could not be downloaded safely.";
    case "update-queued":
      return "Update ready, opens next time";
  }
}
