import type { BalanceMethod } from "@eti/engine";

/**
 * How the balance is heard. The default unless switched in the developer card in About; the older
 * ways stay so a band that reads worse can be compared on the night (tools/replay balance-eval has the
 * measured figures for each). A choice nobody made is not stored, so a later default can still change.
 */
const KEY = "eti.balanceMethod";
const METHODS: readonly BalanceMethod[] = ["templates", "frames", "fine"];
export const DEFAULT_BALANCE_METHOD: BalanceMethod = "fine";

export function readBalanceMethod(storage: Pick<Storage, "getItem">): BalanceMethod {
  try {
    const stored = storage.getItem(KEY);
    return METHODS.find((m) => m === stored) ?? DEFAULT_BALANCE_METHOD;
  } catch {
    return DEFAULT_BALANCE_METHOD;
  }
}

export function writeBalanceMethod(storage: Pick<Storage, "setItem" | "removeItem">, method: BalanceMethod): void {
  try {
    if (method === DEFAULT_BALANCE_METHOD) storage.removeItem(KEY);
    else storage.setItem(KEY, method);
  } catch {
    // The switch just will not persist.
  }
}
