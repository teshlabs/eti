import type { AnalysisFrame } from "@eti/engine";
import type { LiveCapture } from "./capture";

/**
 * Lets several screens listen through one capture. The Android app has one microphone service:
 * asking it to start again while it runs never answers, and stopping it from a second screen
 * would end the service the volunteer is listening with. So the first caller opens it, later
 * callers borrow it, and it closes only when the last one lets go.
 */
export function createCaptureShare(open: () => Promise<LiveCapture>): () => Promise<LiveCapture> {
  let shared: Promise<LiveCapture> | null = null;
  let users = 0;

  return async () => {
    if (!shared) {
      const opening = open();
      shared = opening;
      // A failed start must not be handed to the next caller.
      opening.catch(() => {
        if (shared === opening) shared = null;
      });
    }
    const capture = await shared;
    users += 1;

    const offs = new Set<() => void>();
    const keep = (off: () => void): (() => void) => {
      const once = (): void => {
        off();
        offs.delete(once);
      };
      offs.add(once);
      return once;
    };
    let released = false;

    const handle: LiveCapture = {
      kind: capture.kind,
      report: capture.report,
      sampleRate: capture.sampleRate,
      context: capture.context,
      source: capture.source,
      onFrame: (listener: (frame: AnalysisFrame) => void) => keep(capture.onFrame(listener)),
      async tap(port) {
        return keep(await capture.tap(port));
      },
      stop() {
        if (released) return;
        released = true;
        [...offs].forEach((off) => off());
        users -= 1;
        if (users === 0) {
          shared = null;
          capture.stop();
        }
      },
    };
    const userStop = capture.onUserStop;
    if (userStop) handle.onUserStop = (listener) => keep(userStop.call(capture, listener));
    return handle;
  };
}
