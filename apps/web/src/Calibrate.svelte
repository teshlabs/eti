<script lang="ts">
  import { onDestroy } from "svelte";
  import { testing } from "@eti/dsp";
  import { FAILURE_MESSAGES, classifyFailure, startCapture, type LiveCapture } from "./lib/capture";
  import {
    REFERENCE_APP,
    computeOffset,
    measureSteadyLevel,
    measureWindow,
    offsetPlausible,
    parseReference,
    saveCalibration,
    type CalibrationRecord,
  } from "./lib/calibration";
  import { openDb } from "./lib/db";
  import { createSpeaker, type Playing, type Speaker } from "./lib/speaker";
  import { Banner, Button, ProgressBar, TextField, TopBar } from "./ui";

  let { current, onSaved, onBack }: { current: CalibrationRecord | null; onSaved: (record: CalibrationRecord) => void; onBack: () => void } = $props();

  type Step = "intro" | "measuring" | "enter" | "failed";
  let step = $state<Step>("intro");
  let message = $state("");
  let measuredDbfs = $state(0);
  let typed = $state("");
  let problem = $state("");

  let capture: LiveCapture | null = null;
  let speaker: Speaker | null = null;
  let player: Playing | null = null;

  // Readings come ten a second. The first few seconds are skipped so the Slow meter
  // and the room have settled; then about ten seconds are averaged.
  const SETTLE_SECONDS = 4;
  const MEASURE_SECONDS = 10;

  async function playNoise(active: LiveCapture): Promise<void> {
    // In the Android app the capture has no audio graph, so the speaker makes its own.
    speaker = createSpeaker(active.context);
    const sampleRate = active.context?.sampleRate ?? active.sampleRate;
    const noise = testing.pinkNoise({ sampleRate, durationSeconds: 8, rms: 0.1 });
    player = await speaker.play(noise, sampleRate, { loop: true });
  }

  function cleanup(): void {
    player?.stop();
    player = null;
    speaker?.close();
    speaker = null;
    capture?.stop();
    capture = null;
  }

  async function measure(): Promise<void> {
    step = "measuring";
    message = "Starting the microphone";
    try {
      // The same microphone the service listens with, so the offset fits what Live shows. In the
      // Android app that is the native capture, borrowed if a service is already listening.
      capture = await startCapture();
    } catch (error) {
      message = FAILURE_MESSAGES[classifyFailure(error)];
      step = "failed";
      return;
    }
    const readings: number[] = [];
    const active = capture;
    try {
      await playNoise(active);
    } catch {
      cleanup();
      message = "The phone could not play the noise. Stop any music or video on it and try again.";
      step = "failed";
      return;
    }
    const phase = measureWindow(SETTLE_SECONDS, MEASURE_SECONDS);
    const stopFrames = active.onFrame((frame) => {
      const now = phase(frame.timeSeconds);
      if (now === "settle") {
        message = "Playing noise. Keep the room quiet.";
        return;
      }
      readings.push(frame.level.aSlowDbfs);
      if (now === "measure") return;
      stopFrames();
      const result = measureSteadyLevel(readings);
      cleanup();
      if (!result.ok) {
        message =
          result.reason === "too-quiet"
            ? "The noise was too quiet to measure. Turn the volume up and hold the phones closer to the speaker."
            : "The level kept changing. Keep the room quiet and try again.";
        step = "failed";
        return;
      }
      measuredDbfs = result.meanDb;
      step = "enter";
    });
  }

  async function save(): Promise<void> {
    const parsed = parseReference(typed);
    if (parsed.value === null || parsed.problem === "not-a-number") {
      problem = "Type the number the other app shows, for example 72.";
      return;
    }
    if (parsed.problem === "out-of-range") {
      problem = "That number looks wrong. Sound meters show between 30 and 140.";
      return;
    }
    const offsetDb = computeOffset(parsed.value, measuredDbfs);
    if (!offsetPlausible(offsetDb)) {
      problem = "That does not fit this phone. Measure again and check the number.";
      return;
    }
    const record: CalibrationRecord = { offsetDb, referenceDb: parsed.value, measuredDbfs, reference: REFERENCE_APP, createdAt: Date.now() };
    const db = await openDb();
    await saveCalibration(db, record);
    db.close();
    onSaved(record);
  }

  // Leaving by the back gesture mid-measure must not keep the noise playing or hold the microphone.
  onDestroy(cleanup);

  function back(): void {
    cleanup();
    onBack();
  }
</script>

<section class="page">
  <TopBar onback={back} />
  <header class="stack">
    <h1 class="t-title">Calibrate the phone</h1>
    <p class="t-body dim">So Etí's dB readings match a sound meter. It takes about a minute.</p>
    {#if current}
      <p class="t-body dim">This phone is calibrated against {current.reference}. Calibrate again after changing phone cases or the phone itself.</p>
    {/if}
  </header>

  {#if step === "intro" || step === "failed"}
    <ol class="steps t-body">
      <li>Put this phone next to a second phone running {REFERENCE_APP}, with both microphones facing the same speaker.</li>
      <li>Make the room as quiet as you can.</li>
      <li>Tap the button. This phone plays steady noise for about 15 seconds.</li>
      <li>Read the number {REFERENCE_APP} shows in dB(A) and type it in.</li>
    </ol>
    {#if message}<Banner tone="warn">{message}</Banner>{/if}
    <Button variant="primary" size="lg" onclick={measure}>{step === "failed" ? "Try again" : "Play noise and measure"}</Button>
  {:else if step === "measuring"}
    <div class="panel" aria-live="polite">
      <p class="t-card">{message}</p>
      <ProgressBar windowMs={(SETTLE_SECONDS + MEASURE_SECONDS) * 1000} label="Measuring" />
      <p class="t-small dim">Read {REFERENCE_APP} while this plays. Use the steady value it settles on.</p>
    </div>
  {:else}
    <TextField label="What does {REFERENCE_APP} show, in dB(A)?" inputmode="numeric" autocomplete="off" bind:value={typed} hint="For example 72" error={problem} />
    <Button variant="primary" size="lg" onclick={save}>Save calibration</Button>
  {/if}
</section>

<style>
  .steps {
    margin: 0;
    padding-left: var(--s5);
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }
</style>
