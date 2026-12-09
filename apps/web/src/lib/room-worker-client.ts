import type { Sweep } from "@eti/dsp";
import RoomWorker from "../room-worker.ts?worker";
import type { RoomReply, RoomRequest } from "../room-worker";
import type { Measure } from "./soundcheck-flow";

/** A `Measure` that runs the room analysis in a worker thread and ends the worker when done. */
export function createWorkerMeasure(): Measure {
  return (recordings, sweep: Sweep) =>
    new Promise((resolve, reject) => {
      const worker = new RoomWorker();
      worker.onmessage = (event: MessageEvent<RoomReply>) => {
        worker.terminate();
        if (event.data.error) reject(new Error(event.data.error));
        else resolve(event.data.measurement);
      };
      worker.onerror = () => {
        worker.terminate();
        reject(new Error("The room analysis stopped."));
      };
      const request: RoomRequest = { id: 1, recordings, sweepSpec: sweep.spec };
      worker.postMessage(request);
    });
}
