/**
 * Off unless switched on by hand. Kept apart from lib/splitter.ts so the first screen does not carry the splitter
 * for a switch that is off.
 */
export function splitterSwitchOn(storage: Pick<Storage, "getItem"> | null): boolean {
  try {
    return storage?.getItem("eti.splitter") === "on";
  } catch {
    return false;
  }
}
