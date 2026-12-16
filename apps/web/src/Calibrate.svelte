<script lang="ts">
  import { testing } from "@eti/dsp";
  import { startCapture, type LiveCapture } from "./lib/capture";
  import {
    REFERENCE_APP,
    computeOffset,
    measureSteadyLevel,
    offsetPlausible,
    parseReference,
    saveCalibration,
    type CalibrationRecord,
  } from "./lib/calibration";
  import { openDb } from "./lib/db";
  import { GlassButton, PrimaryButton } from "./ui";

  let { current, onSaved, onBack }: { current: CalibrationRecord | null; onSaved: (record: CalibrationRecord) => void; onBack: () => void } = $props();

  type Step = "intro" | "measuring" | "enter" | "failed";
  let step = $state<Step>("intro");
  let message = $state("");
  let measuredDbfs = $state(0);
  let typed = $state("");
  let problem = $state("");

  let capture: LiveCapture | null = null;
  let player: AudioBufferSourceNode | null = null;

  // Readings come ten a second. The first few seconds are skipped so the Slow meter
  // and the room have settled; then about ten seconds are averaged.
  const SETTLE_SECONDS = 4;
  const MEASURE_SECONDS = 10;

  function playNoise(context: AudioContext): void {
    const noise = testing.pinkNoise({ sampleRate: context.sampleRate, durationSeconds: 8, rms: 0.1 });
    const buffer = context.createBuffer(1, noise.length, context.sampleRate);
    buffer.copyToChannel(noise as Float32Array<ArrayBuffer>, 0);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(context.destination);
    source.start();
    player = source;
  }

  function cleanup(): void {
    player?.stop();
    player = null;
    capture?.stop();
    capture = null;
  }

  async function measure(): Promise<void> {
    step = "measuring";
    message = "Starting the microphone";
    try {
      capture = await startCapture({ needsAudioGraph: true });
    } catch {
      message = "Etí could not use the microphone.";
      step = "failed";
      return;
    }
    const readings: number[] = [];
    const active = capture;
    if (!active.context) throw new Error("Calibration needs the browser microphone");
    playNoise(active.context);
    const stopFrames = active.onFrame((frame) => {
      if (frame.timeSeconds < SETTLE_SECONDS) {
        message = "Playing noise. Keep the room quiet.";
        return;
      }
      readings.push(frame.level.aSlowDbfs);
      if (frame.timeSeconds < SETTLE_SECONDS + MEASURE_SECONDS) return;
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

  function back(): void {
    cleanup();
    onBack();
  }
</script>

<section class="screen k-screen stack">
  <header class="topbar">
    <GlassButton size="icon" label="Back" onclick={back}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
    </GlassButton>
    <span class="spacer" aria-hidden="true"></span>
  </header>
  <section class="head">
    <h1 class="title">Calibrate</h1>
    {#if current}
      <p class="lede dim">This phone is calibrated against {current.reference}. Calibrate again after changing phone cases or the phone itself.</p>
    {/if}
  </section>

  {#if step === "intro" || step === "failed"}
    <ol class="steps">
      <li>Put this phone next to a second phone running {REFERENCE_APP}, with both microphones facing the same speaker.</li>
      <li>Make the room as quiet as you can.</li>
      <li>Tap the button. This phone plays steady noise for about 15 seconds.</li>
      <li>Read the number {REFERENCE_APP} shows in dB(A) and type it in.</li>
    </ol>
    {#if message}<p class="notice" role="alert">{message}</p>{/if}
    <PrimaryButton size="fix" onclick={measure}>{step === "failed" ? "Try again" : "Play noise and measure"}</PrimaryButton>
  {:else if step === "measuring"}
    <p aria-live="polite">{message}</p>
    <p class="dim small">Read {REFERENCE_APP} while this plays. Use the steady value it settles on.</p>
  {:else}
    <label class="label" for="reference">What does {REFERENCE_APP} show, in dB(A)?</label>
    <input id="reference" class="field" inputmode="decimal" autocomplete="off" bind:value={typed} placeholder="72" />
    {#if problem}<p class="notice" role="alert">{problem}</p>{/if}
    <PrimaryButton size="fix" onclick={save}>Save calibration</PrimaryButton>
  {/if}
</section>

<style>
  .stack {
    gap: 14px;
  }
  .spacer {
    width: 44px;
    height: 44px;
  }
  p {
    margin: 0;
  }
  .small {
    font-size: 13px;
    line-height: 18px;
  }
  .steps {
    margin: 0;
    padding-left: 20px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
</style>

