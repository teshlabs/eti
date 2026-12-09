// Works out the room from the three recordings. It runs here, not on the page, because
// the deconvolution takes several seconds and the screen must keep moving meanwhile.
import { createSweep, measureRoom, type RoomMeasurement, type SweepSpec } from "@eti/dsp";

export interface RoomRequest {
  id: number;
  recordings: Float32Array[];
  sweepSpec: Required<SweepSpec>;
}

export interface RoomReply {
  id: number;
  measurement: RoomMeasurement | null;
  error?: string;
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<RoomRequest>) => void) | null;
  postMessage(message: RoomReply): void;
};

scope.onmessage = (event) => {
  const { id, recordings, sweepSpec } = event.data;
  try {
    scope.postMessage({ id, measurement: measureRoom(recordings, createSweep(sweepSpec)) });
  } catch (error) {
    scope.postMessage({ id, measurement: null, error: error instanceof Error ? error.message : "failed" });
  }
};
