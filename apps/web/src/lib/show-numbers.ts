/**
 * "Show numbers" is one switch for the whole phone. An engineer turns it on once and keeps it,
 * so it is stored on the phone and not with a setup.
 */

const KEY = "eti.showNumbers";

export function readShowNumbers(storage: Pick<Storage, "getItem">): boolean {
  try {
    return storage.getItem(KEY) === "on";
  } catch {
    // Storage can be blocked; numbers stay hidden, which is the safe default.
    return false;
  }
}

export function writeShowNumbers(storage: Pick<Storage, "setItem" | "removeItem">, on: boolean): void {
  try {
    if (on) storage.setItem(KEY, "on");
    else storage.removeItem(KEY);
  } catch {
    // The switch simply will not persist.
  }
}
