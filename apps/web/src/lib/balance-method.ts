import type { BalanceMethod } from "@eti/engine";

/**
 * How the balance is heard. Frame by frame unless switched back in the developer card in About; the
 * old way stays so a band that reads worse can be compared on the night (tools/replay balance-eval has
 * the measured figures for both). A choice nobody made is not stored, so a later default can still change.
 */
const KEY = "eti.balanceMethod";

export function readBalanceMethod(storage: Pick<Storage, "getItem">): BalanceMethod {
  try {
    return storage.getItem(KEY) === "templates" ? "templates" : "frames";
  } catch {
    return "frames";
  }
}

export function writeBalanceMethod(storage: Pick<Storage, "setItem" | "removeItem">, method: BalanceMethod): void {
  try {
    if (method === "templates") storage.setItem(KEY, "templates");
    else storage.removeItem(KEY);
  } catch {
    // The switch just will not persist.
  }
}
