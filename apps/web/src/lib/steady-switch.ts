/**
 * The steady Hearing list is on unless the phone's storage says `eti.steadyHearing` is "off", which
 * brings back the raw half-second list without a new build, the same way `eti.recogniser` picks an
 * older reading.
 */
export function steadyHearingOn(storage: Pick<Storage, "getItem"> | null): boolean {
  try {
    return storage?.getItem("eti.steadyHearing") !== "off";
  } catch {
    return true;
  }
}
