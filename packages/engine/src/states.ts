import type { Moment } from "@eti/ml";
import type { GuardIssue } from "./guard";
import type { WatchdogState } from "./watchdog";

/**
 * Every way Etí can be unable to do its job, in the approved wording (docs/design/States.dc.html and
 * plan section 10), and the rule that decides which one the volunteer sees. The rule behind all of
 * them: when Etí is not sure, it says so and waits. It never guesses.
 *
 * This is a pure function of what the app can observe, so each state is tested by supplying that
 * observation, and the app only has to supply it.
 */

export type StateId =
  | "mic-off"
  | "restart-failed"
  | "restarting"
  | "paused"
  | "silent"
  | "hold-still"
  | "too-loud-to-measure"
  | "worse"
  | "not-sure"
  | "waiting-for-music"
  | "settling"
  | "saving-battery"
  | "offline";

export interface Notice {
  id: StateId;
  /** The small line above the title: when this happens. */
  when: string;
  title: string;
  body: string;
  /** Urgent means the volunteer has to do something for the app to keep working. */
  urgent: boolean;
  /** A button, when there is something for the volunteer to press. */
  action?: { id: "allow-mic" | "retry" | "put-back-done"; label: string };
}

export interface StateInput {
  micPermission: "granted" | "denied" | "unknown";
  watchdog: WatchdogState;
  /** False while the page is hidden, a call is in progress or the screen is locked on the web. */
  visible: boolean;
  online: boolean;
  guardIssues: readonly GuardIssue[];
  guardConfidence: number;
  moment: Moment | null;
  momentConfirmed: boolean;
  /** The decision layer is holding still after a big change. */
  coolingDown: boolean;
  /** Text for the "Put it back" instruction when the last fix made things worse, or null. */
  worseUndo: string | null;
  battery: { level: number; charging: boolean } | null;
  hot: boolean;
}

export const LOW_BATTERY = 0.15;

/** Highest priority first. The first urgent or blocking state replaces the verdict; the rest are small notes. */
export function liveNotices(input: StateInput): Notice[] {
  const out: Notice[] = [];

  if (input.micPermission === "denied") {
    out.push({ id: "mic-off", when: "Mic permission off", title: "Can't hear the room", body: "Allow the microphone so the app can listen.", urgent: true, action: { id: "allow-mic", label: "Allow microphone" } });
  }
  if (input.watchdog === "gave-up") {
    out.push({ id: "restart-failed", when: "The listening stopped and would not restart", title: "Etí stopped listening", body: "It tried three times to start again. Your service so far is saved.", urgent: true, action: { id: "retry", label: "Try again" } });
  } else if (input.watchdog === "restarting") {
    out.push({ id: "restarting", when: "The listening stopped", title: "Starting again", body: "Etí is restarting its listening. Your service so far is kept.", urgent: false });
  }
  if (!input.visible) {
    out.push({ id: "paused", when: "Phone call or app closed", title: "Paused", body: "Listening stops during a call and picks up when you come back. Nothing is lost.", urgent: false });
  }
  if (input.guardIssues.includes("silent") && !input.guardIssues.includes("covered")) {
    // Not in the approved set: a mic that gives no sound at all is not the same as a quiet room.
    out.push({ id: "silent", when: "The microphone gives no sound", title: "Can't hear anything", body: "The microphone is giving no sound. Check it is not covered, and not muted in the phone's settings.", urgent: true });
  }
  if (input.guardIssues.includes("handling") || input.guardIssues.includes("covered")) {
    out.push({ id: "hold-still", when: "Phone knocked, covered or in a pocket", title: "Check the phone", body: "Readings pause for a moment. A knock or something over the mic changes the sound. Holding the phone is fine.", urgent: true });
  }
  if (input.guardIssues.includes("clipping")) {
    out.push({ id: "too-loud-to-measure", when: "Room louder than the phone can measure", title: "Too loud to measure exactly", body: 'Levels show as "over 100 dB". Tips about balance are paused until it comes down.', urgent: true });
  }
  if (input.worseUndo !== null) {
    out.push({ id: "worse", when: "A tip did not help", title: "That didn't help", body: `${input.worseUndo} The app will try something else.`, urgent: true, action: { id: "put-back-done", label: "Done, I put it back" } });
  }
  const trusted = input.guardConfidence >= 0.5;
  if (!trusted && !out.some((n) => n.id === "hold-still" || n.id === "too-loud-to-measure" || n.id === "silent" || n.id === "paused")) {
    out.push({ id: "not-sure", when: "The listening is unclear", title: "Etí is not sure right now", body: "The listening is not clear enough to give advice. Check the phone is steady and uncovered.", urgent: false });
  }
  if (input.moment === "silence-crowd" && input.momentConfirmed) {
    out.push({ id: "waiting-for-music", when: "Only room noise", title: "Waiting for the music", body: "Nothing to judge right now. Tips come back when the band or a mic is in use.", urgent: false });
  }
  if (input.coolingDown) {
    out.push({ id: "settling", when: "A big change in the sound", title: "Settling", body: "Something changed a lot. Tips wait 20 seconds so they do not chase the moment.", urgent: false });
  }
  const lowBattery = input.battery !== null && !input.battery.charging && input.battery.level <= LOW_BATTERY;
  if (lowBattery || input.hot) {
    out.push({ id: "saving-battery", when: "Battery low or phone hot", title: "Saving battery", body: "The screen is dimmed and listening continues. Plug in if you can.", urgent: false });
  }
  if (!input.online) {
    out.push({ id: "offline", when: "No internet", title: "Offline", body: "Meters, the feedback watch and the main tips still work. Longer advice comes back when you are online.", urgent: false });
  }
  return out;
}

/** The one state that replaces the verdict card, and the rest as short notes. Notes that matter only to the app's own health stay quiet. */
export function splitNotices(list: readonly Notice[]): { primary: Notice | null; notes: Notice[] } {
  // Offline and saving battery never hide the verdict: the meters and tips still work, so they are notes.
  const blocking = list.filter((n) => n.id !== "offline" && n.id !== "saving-battery" && n.id !== "settling");
  const primary = blocking[0] ?? null;
  return { primary, notes: list.filter((n) => n !== primary) };
}

/** True when balance advice must wait: the readings under it cannot be trusted or nobody is playing. */
export function advicePaused(list: readonly Notice[]): boolean {
  return list.some((n) => n.id === "hold-still" || n.id === "too-loud-to-measure" || n.id === "silent" || n.id === "paused" || n.id === "waiting-for-music" || n.id === "restarting" || n.id === "mic-off");
}
