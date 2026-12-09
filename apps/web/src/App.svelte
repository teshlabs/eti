<script lang="ts">
  import {
    FAILURE_MESSAGES,
    RAW_CONSTRAINTS,
    classifyFailure,
    startCapture,
    type CaptureReport,
    type LiveCapture,
    type Stage,
  } from "./lib/capture";
  import { formatLevel, numberRows } from "./lib/format";
  import About from "./About.svelte";
  import { readDeveloperMode, writeDeveloperMode } from "./lib/developer-mode";
  import Recordings from "./Recordings.svelte";
  import Calibrate from "./Calibrate.svelte";
  import { loadCalibration, type CalibrationRecord } from "./lib/calibration";
  import { openDb } from "./lib/db";

  type Screen = "idle" | "asking" | "live" | "failed";

  let screen = $state<Screen>("idle");
  let report = $state<CaptureReport | null>(null);
  let failure = $state("");
  let levelDb = $state<number | null>(null);
  let numbersOpen = $state(false);
  let view = $state<"main" | "about" | "calibrate">("main");
  let calibration = $state<CalibrationRecord | null>(null);

  // The saved offset turns dBFS into dB SPL on the Live screen; load it once at start.
  void openDb()
    .then(async (db) => {
      calibration = await loadCalibration(db);
      db.close();
    })
    .catch(() => {});
  let developerMode = $state(readDeveloperMode(localStorage));

  let capture = $state<LiveCapture | null>(null);
  let recordings: ReturnType<typeof Recordings> | undefined = $state();
  let stopFrames: (() => void) | undefined;

  // The bar covers -60 dBFS to 0 dBFS.
  const levelPercent = $derived(levelDb === null ? 0 : Math.max(0, Math.min(100, ((levelDb + 60) / 60) * 100)));

  const numbers = $derived(report ? numberRows(report) : []);

  const stageWord: Record<Stage, string> = { off: "Off", on: "On", unknown: "Not reported" };

  async function start(): Promise<void> {
    screen = "asking";
    try {
      capture = await startCapture();
    } catch (error) {
      failure = FAILURE_MESSAGES[classifyFailure(error)];
      screen = "failed";
      return;
    }
    report = capture.report;
    stopFrames = capture.onFrame((frame) => {
      const db = frame.level.zSlowDbfs;
      levelDb = Number.isFinite(db) ? db : null;
    });
    screen = "live";
  }

  async function setDeveloperMode(on: boolean): Promise<void> {
    // Turning it off while recording would orphan the recorder, so finish that first.
    if (!on) await recordings?.stopRecording();
    developerMode = on;
    writeDeveloperMode(localStorage, on);
  }

  async function stop(): Promise<void> {
    stopFrames?.();
    // Save the end of any recording before the microphone goes away.
    await recordings?.stopRecording();
    capture?.stop();
    capture = null;
    levelDb = null;
    report = null;
    screen = "idle";
  }
</script>

<main>
  <header>
    <span class="brand">Tesh Labs</span>
    {#if view === "main"}
      <button class="link" onclick={() => (view = "about")}>About</button>
    {/if}
  </header>

  {#if view === "calibrate"}
    <Calibrate
      current={calibration}
      onSaved={(record) => {
        calibration = record;
        view = "about";
      }}
      onBack={() => (view = "about")}
    />
  {:else if view === "about"}
    <About
      calibrated={calibration !== null}
      onCalibrate={() => (view = "calibrate")}
      version={__APP_VERSION__}
      {developerMode}
      onEnableDeveloper={() => void setDeveloperMode(true)}
      onDisableDeveloper={() => void setDeveloperMode(false)}
      onBack={() => (view = "main")}
    />
  {:else}

  <section class="intro">
    <h1>Etí</h1>
    <p class="dim">Put the phone where the congregation sits, then start listening.</p>
  </section>

  {#if screen === "idle" || screen === "failed" || screen === "asking"}
    <button class="primary" onclick={start} disabled={screen === "asking"}>
      <span class="title">{screen === "asking" ? "Waiting for the microphone" : "Start listening"}</span>
      <span class="sub">Etí asks to use the microphone. Sound stays on this phone.</span>
    </button>
    {#if screen === "failed"}
      <p class="notice" role="alert">{failure}</p>
    {/if}
  {:else if report}
    <section class="card" aria-live="polite">
      <h2>Microphone is live</h2>
      <div class="meter" role="img" aria-label={levelDb === null ? "No sound" : `Level ${Math.round(levelDb)} decibels full scale`}>
        <div class="bar" style:width="{levelPercent}%"></div>
      </div>
      <p class="dim small">
        {formatLevel(levelDb) ?? "No sound yet"}
      </p>
    </section>

    <section class="card">
      <h2>Is the phone changing the sound?</h2>
      <p class:warn={report.processingOff === false}>
        {#if report.processingOff === true}
          No. Echo cancellation, noise suppression and auto gain are all off.
        {:else if report.processingOff === false}
          Yes. This phone is still processing the sound, so Etí will be less sure.
        {:else}
          Not sure. This browser does not say what it applied.
        {/if}
      </p>
      <dl>
        <dt>Echo cancellation</dt><dd>{stageWord[report.echoCancellation]}</dd>
        <dt>Noise suppression</dt><dd>{stageWord[report.noiseSuppression]}</dd>
        <dt>Auto gain</dt><dd>{stageWord[report.autoGainControl]}</dd>
      </dl>
    </section>

    {#if numbers.length > 0}
      <details class="card" bind:open={numbersOpen}>
        <summary>
          <span>Numbers</span>
          <span class="hint dim small">
            {numbersOpen ? "Tap to hide" : "Tap to show"}
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d={numbersOpen ? "M3 10l5-5 5 5" : "M3 6l5 5 5-5"} />
            </svg>
          </span>
        </summary>
        <dl>
          {#each numbers as row (row.label)}
            <dt>{row.label}</dt><dd>{row.value}</dd>
          {/each}
        </dl>
        <p class="dim small wrap">Asked for: {JSON.stringify(RAW_CONSTRAINTS)}</p>
      </details>
    {/if}

    <button class="secondary" onclick={stop}>Stop listening</button>
  {/if}

  {#if developerMode}
    <Recordings bind:this={recordings} {capture} />
  {/if}
  {/if}
</main>

<style>
  main {
    max-width: 430px;
    margin: 0 auto;
    padding: 16px 20px 32px;
    display: flex;
    flex-direction: column;
    gap: 18px;
    min-height: 100dvh;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
  }
  button.link {
    min-height: 44px;
    min-width: 44px;
    background: transparent;
    border: 0;
    color: var(--text);
    padding: 0;
    font-weight: 400;
    text-decoration: underline;
    flex-direction: row;
    align-items: center;
    justify-content: flex-end;
  }
  .brand {
    font-weight: 600;
    font-size: 17px;
  }
  h1 {
    margin: 0;
    font-size: 28px;
    line-height: 32px;
    font-weight: 600;
  }
  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
  p {
    margin: 0;
  }
  .intro {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .dim {
    color: var(--dim);
  }
  .wrap {
    overflow-wrap: anywhere;
  }
  .small {
    font-size: 13px;
    line-height: 18px;
  }
  button {
    min-height: 56px;
    border-radius: 14px;
    padding: 12px 18px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    text-align: left;
    cursor: pointer;
  }
  button.primary {
    min-height: 64px;
    border: 0;
    background: var(--accent);
    color: var(--bg);
  }
  button.primary:disabled {
    opacity: 0.7;
    cursor: default;
  }
  button.secondary {
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
    font-weight: 600;
  }
  .title {
    font-size: 18px;
    font-weight: 600;
  }
  .sub {
    font-size: 13px;
    line-height: 18px;
  }
  .card {
    background: var(--panel);
    border-radius: 14px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    list-style: none;
    font-weight: 600;
    cursor: pointer;
  }
  details.card {
    padding-block: 4px;
  }
  details.card[open] {
    padding-bottom: 16px;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  .hint {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 400;
  }
  .meter {
    height: 14px;
    border-radius: 7px;
    background: var(--rule);
    overflow: hidden;
  }
  .bar {
    height: 100%;
    background: var(--text);
  }
  dl {
    margin: 0;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 8px 12px;
    font-size: 15px;
  }
  dt {
    color: var(--dim);
  }
  dd {
    margin: 0;
    text-align: right;
  }
  .warn,
  .notice {
    color: var(--accent);
  }
  .notice {
    border: 1px solid var(--accent);
    border-radius: 14px;
    padding: 12px 16px;
  }
</style>
