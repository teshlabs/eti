import MlWorker from "../ml-worker.ts?worker";
import type { MlInit, MlReply, MlSummary } from "../ml-worker";
import type { LiveCapture } from "./capture";

export type RecognitionStatus = "loading" | "ready" | "failed";

export interface Recognition {
  status(): RecognitionStatus;
  /** Why it failed, in words for a volunteer. Empty unless failed. */
  reason(): string;
  onResult(listener: (summary: MlSummary) => void): () => void;
  onStatus(listener: (status: RecognitionStatus) => void): () => void;
  stop(): void;
}

/**
 * Starts recognition on the same microphone the meters use. If anything here fails the
 * meters carry on; the Live screen just says the extra help is off.
 */
/**
 * Which instrument reading runs. "round4" lays the music head (trained on real recorded songs) over
 * round 3, for the entries it measured better on; it needs music-head.json beside the church head, and
 * without that file it is exactly round 3. "round3" adds the head trained on Etí Church Bench;
 * "round2" is the earlier reading, kept whole as the fallback. "round5" is round 3 with YAMNet hearing
 * the band level-matched, as the bench did. Set `eti.recogniser` to "round6", "round5", "round4", "round3" or
 * "round2" in storage to switch without a new build; any failure to load a file also falls back.
 */
export type RecogniserChoice = "round2" | "round3" | "round4" | "round5" | "round6";

/**
 * Round 3 was the default from 19 Dec 2026. Measured on 73 real recordings of one sound alone (a singer, piano, keys,
 * bass, drums, a crowd), the round 4 music head named horns, woodwind or strings that were not there on
 * 58% to 68% of them, against 11% to 29% for round 3 (tools/replay phantom-eval, 19 Dec 2026), which is
 * the "instruments that are not playing" Daniel heard in worship. Round 4 stays one setting away.
 *
 * Round 5 is the default from 20 Dec 2026. On the same recordings heard by a phone at the back or upstairs
 * (peaks at -36 dBFS), round 3 named what was playing on 22% of them through a church and 34% from a small
 * speaker; level-matched, 43% and 62%, the same as round 3 near the speakers (45% and 60%). Things named
 * that were not playing went from 18% to 22% through a church at the back, the rate round 3 has near the
 * speakers (tools/replay phantom-eval --levels, mn10).
 *
 * Round 6 is the default from 21 Dec 2026: round 5 with the band head over piano, guitars and, on mn10,
 * drums, trained on OpenMIC songs and 3,800 solo recordings so a flute or a cello alone is not heard as a
 * piano. Each bar was chosen in this code (tools/replay band-tune-cli.ts) on 430 FSD50K solo recordings it
 * never trained on, each half checked with the bars the other half chose, heard from a small speaker and
 * through a church, near and far. With mn10, the instrument playing is named on 36% of them against 33%,
 * piano 35% against 31%, guitars 37% against 27%, and something not playing is named on 26% against 27%.
 * On band songs through a church (OpenMIC test), piano is named on 31% of the songs that have it and is
 * right every time, and guitars on 56% and right 96% of the time (training/scripts/band_measure.py).
 * Daniel's rule (20 Dec 2026): name more, never more of what is not there.
 */
export const DEFAULT_RECOGNISER: RecogniserChoice = "round6";

export function recogniserChoice(storage: Pick<Storage, "getItem"> | null): RecogniserChoice {
  try {
    const stored = storage?.getItem("eti.recogniser");
    return stored === "round2" || stored === "round3" || stored === "round4" || stored === "round5" || stored === "round6" ? stored : DEFAULT_RECOGNISER;
  } catch {
    return DEFAULT_RECOGNISER;
  }
}

const storedChoice = (): RecogniserChoice => recogniserChoice(typeof localStorage === "undefined" ? null : localStorage);

export async function startRecognition(
  capture: LiveCapture,
  modelUrl = "/models/yamnet.onnx",
  calibrationUrl = "/models/church-calibration.json",
  choice: RecogniserChoice = storedChoice(),
): Promise<Recognition> {
  const headUrl = choice === "round2" ? undefined : "/models/church-head.json";
  // The worker picks the music head on the same ear as the church head that ends up running.
  const musicHeadUrl = choice === "round4" ? "/models/music-head.json" : choice === "round6" ? "/models/band-head.json" : undefined;
  const levelMatch = choice === "round5" || choice === "round6";
  const channel = new MessageChannel();
  const stopTap = await capture.tap(channel.port1);
  const worker = new MlWorker();
  let state: RecognitionStatus = "loading";
  let why = "";
  const results = new Set<(s: MlSummary) => void>();
  const statuses = new Set<(s: RecognitionStatus) => void>();
  const setState = (next: RecognitionStatus): void => {
    state = next;
    for (const l of statuses) l(next);
  };

  worker.onmessage = (event: MessageEvent<MlReply>) => {
    const reply = event.data;
    if (reply.type === "ready") setState("ready");
    else if (reply.type === "failed") {
      why = reply.message;
      setState("failed");
    } else for (const l of results) l(reply.summary);
  };
  worker.onerror = () => {
    why = "Recognition stopped unexpectedly.";
    setState("failed");
  };
  // The YAMNet head sits beside the main one, for a phone too slow to run two ears in time.
  const fallbackHeadUrl = headUrl ? headUrl.replace(/\.json$/, "-yamnet.json") : undefined;
  const init: MlInit = { type: "init", inputRate: capture.sampleRate, audio: channel.port2, modelUrl, calibrationUrl, ...(headUrl ? { headUrl } : {}), ...(fallbackHeadUrl ? { fallbackHeadUrl } : {}), ...(musicHeadUrl ? { musicHeadUrl } : {}), ...(levelMatch ? { levelMatch } : {}) };
  worker.postMessage(init, [channel.port2]);

  return {
    status: () => state,
    reason: () => why,
    onResult: (l) => {
      results.add(l);
      return () => results.delete(l);
    },
    onStatus: (l) => {
      statuses.add(l);
      return () => statuses.delete(l);
    },
    stop() {
      results.clear();
      statuses.clear();
      stopTap();
      worker.terminate();
    },
  };
}
