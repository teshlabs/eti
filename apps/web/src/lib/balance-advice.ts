/**
 * Whether the balance estimate may drive advice. It is off by default and stays off until the estimator meets its
 * accuracy target on real recordings; the switch is in the developer card in About so it can be tried on a real mix.
 */
const KEY = "eti.balanceAdvice";

export function readBalanceAdvice(storage: Pick<Storage, "getItem">): boolean {
  try {
    return storage.getItem(KEY) === "on";
  } catch {
    // Storage can be blocked (private mode); off is the safe answer.
    return false;
  }
}

export function writeBalanceAdvice(storage: Pick<Storage, "setItem" | "removeItem">, on: boolean): void {
  try {
    if (on) storage.setItem(KEY, "on");
    else storage.removeItem(KEY);
  } catch {
    // The switch just will not persist.
  }
}
