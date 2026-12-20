/**
 * Whether every part of the balance estimate may drive advice. Off by default: only the keys and bass calls measured
 * reliable do (advisor.ts clearCalls). The switch is in the developer card in About so the rest can be tried on a real mix.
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
