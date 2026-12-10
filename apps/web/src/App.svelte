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
  import { numberRows } from "./lib/format";
  import About from "./About.svelte";
  import { readDeveloperMode, writeDeveloperMode } from "./lib/developer-mode";
  import Recordings from "./Recordings.svelte";
  import Labelling from "./Labelling.svelte";
  import Calibrate from "./Calibrate.svelte";
  import Live from "./Live.svelte";
  import { createInstrumentTracker, createMomentTracker, type AnalysisFrame, type InstrumentState, type MomentState } from "@eti/engine";
  import type { Moment } from "@eti/ml";
  import { startRecognition, type Recognition, type RecognitionStatus } from "./lib/recognition";
  import { loadCalibration, type CalibrationRecord } from "./lib/calibration";
  import { openDb } from "./lib/db";
  import Setup from "./Setup.svelte";
  import Mixer from "./Mixer.svelte";
  import Soundcheck from "./Soundcheck.svelte";
  import { loadSetting, saveSetting } from "./lib/settings";
  import { SETUP_KEY, defaultSetup, sanitiseSetup, setupSummary, type SetupRecord } from "./lib/setup";
  import { MIXER_KEY, defaultMixer, profileFor, reconcileChannels, sanitiseMixer, type MixerRecord } from "./lib/mixer-setup";
  import { ROOM_KEY, roomStatus, type RoomRecord } from "./lib/room-store";

  type Screen = "idle" | "asking" | "live" | "failed";

  let screen = $state<Screen>("idle");
  let report = $state<CaptureReport | null>(null);
  let failure = $state("");
  let frame = $state.raw<AnalysisFrame | null>(null);
  let numbersOpen = $state(false);
  let view = $state<"main" | "about" | "calibrate" | "setup" | "mixer" | "soundcheck" | "label">("main");
  let calibration = $state<CalibrationRecord | null>(null);
  let setup = $state<SetupRecord | null>(null);
  let mixer = $state<MixerRecord | null>(null);
  let room = $state<RoomRecord | null>(null);
  let setupSaved = $state(false);

  // The saved offset turns dBFS into dB SPL on the Live screen; the setup, mixer and room
  // come back from the last visit. All are loaded once at start.
  void openDb()
    .then(async (db) => {
      calibration = await loadCalibration(db);
      const savedSetup = await loadSetting<unknown>(db, SETUP_KEY);
      setupSaved = savedSetup !== null;
      setup = savedSetup === null ? defaultSetup() : sanitiseSetup(savedSetup);
      const savedMixer = await loadSetting<unknown>(db, MIXER_KEY);
      mixer = savedMixer === null ? defaultMixer(setup) : sanitiseMixer(savedMixer, setup);
      room = await loadSetting<RoomRecord>(db, ROOM_KEY);
      db.close();
    })
    .catch(() => {
      setup = defaultSetup();
      mixer = defaultMixer(setup);
    });

  async function persist(key: string, value: unknown): Promise<void> {
    try {
      const db = await openDb();
      await saveSetting(db, key, value);
      db.close();
    } catch {
      // Not being able to save must not stop the volunteer from working; the next change tries again.
    }
  }

  function changeSetup(next: SetupRecord): void {
    setup = { ...next, updatedAt: Date.now() };
    setupSaved = true;
    void persist(SETUP_KEY, setup);
  }

  function changeMixer(next: MixerRecord): void {
    const merged = { ...next, updatedAt: Date.now() };
    merged.profileId = profileFor(merged).id;
    mixer = merged;
    void persist(MIXER_KEY, merged);
  }

  // Going from step 1 to step 2 brings the channel list in line with the counts, keeping renames.
  function toMixer(): void {
    if (setup && mixer) changeMixer({ ...mixer, channels: reconcileChannels(mixer.channels, setup) });
    view = "mixer";
  }

  function changeRoom(next: RoomRecord): void {
    room = next;
    void persist(ROOM_KEY, next);
  }
  let developerMode = $state(readDeveloperMode(localStorage));

  let capture = $state<LiveCapture | null>(null);
  let recordings: ReturnType<typeof Recordings> | undefined = $state();
  let stopFrames: (() => void) | undefined;

  // Recognition is extra help on top of the meters. If it cannot start, everything else keeps working.
  let recognition: Recognition | null = null;
  let recognitionStatus = $state<RecognitionStatus | "off">("off");
  let momentState = $state.raw<MomentState | null>(null);
  let instrumentState = $state.raw<InstrumentState[] | null>(null);
  const momentTracker = createMomentTracker();
  const instrumentTracker = createInstrumentTracker();
  let stopRecognition: Array<() => void> = [];

  async function startRecognitionFor(live: LiveCapture): Promise<void> {
    momentTracker.reset();
    instrumentTracker.reset();
    try {
      recognition = await startRecognition(live);
    } catch {
      recognitionStatus = "failed";
      return;
    }
    recognitionStatus = recognition.status();
    stopRecognition = [
      recognition.onStatus((next) => (recognitionStatus = next)),
      recognition.onResult((summary) => {
        momentState = momentTracker.update(summary.timeSeconds, summary.moment);
        instrumentState = instrumentTracker.update(summary.timeSeconds, summary.instruments);
      }),
    ];
  }

  function pickMoment(moment: Moment): void {
    momentState = momentTracker.setManual(moment, frame?.timeSeconds ?? 0);
  }
  function autoMoment(): void {
    momentState = momentTracker.clearManual(frame?.timeSeconds ?? 0);
  }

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
    stopFrames = capture.onFrame((next) => {
      frame = next;
    });
    screen = "live";
    void startRecognitionFor(capture);
  }

  async function setDeveloperMode(on: boolean): Promise<void> {
    // Turning it off while recording would orphan the recorder, so finish that first.
    if (!on) await recordings?.stopRecording();
    developerMode = on;
    writeDeveloperMode(localStorage, on);
  }

  async function stop(): Promise<void> {
    stopFrames?.();
    stopRecognition.forEach((off) => off());
    stopRecognition = [];
    recognition?.stop();
    recognition = null;
    recognitionStatus = "off";
    momentState = null;
    instrumentState = null;
    // Save the end of any recording before the microphone goes away.
    await recordings?.stopRecording();
    capture?.stop();
    capture = null;
    frame = null;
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

  {#if view === "setup" && setup}
    <Setup value={setup} onChange={changeSetup} onNext={toMixer} onBack={() => (view = "main")} />
  {:else if view === "mixer" && mixer}
    <Mixer value={mixer} onChange={changeMixer} onNext={() => (view = "soundcheck")} onBack={() => (view = "setup")} />
  {:else if view === "soundcheck"}
    <Soundcheck
      saved={room}
      onResult={changeRoom}
      onStartListening={() => {
        view = "main";
        void start();
      }}
      onBack={() => (view = "mixer")}
    />
  {:else if view === "label" && developerMode}
    <Labelling onBack={() => (view = "main")} />
  {:else if view === "calibrate"}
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

  {#if screen === "idle" && setup && mixer}
    <section class="card church">
      <h2>Your church</h2>
      {#if setupSaved}
        <p class="dim">{mixer.brand === "Not sure" ? "Mixer not named" : `${mixer.brand} ${mixer.model}`} · {setupSummary(setup)}</p>
        <p class="dim">{roomStatus(room)}</p>
      {:else}
        <p class="dim">Tell Etí what you have and learn the room. It takes about five minutes.</p>
      {/if}
      <button class="primary" onclick={() => (view = "setup")}>
        <span class="title">{setupSaved ? "Change your setup" : "Set up your church"}</span>
      </button>
      {#if setupSaved}
        <button class="secondary" onclick={() => (view = "soundcheck")}>{room ? "Do the soundcheck again" : "Start soundcheck"}</button>
      {/if}
    </section>
  {/if}

  {#if screen === "idle" || screen === "failed" || screen === "asking"}
    <button class="primary" onclick={start} disabled={screen === "asking"}>
      <span class="title">{screen === "asking" ? "Waiting for the microphone" : "Start listening"}</span>
      <span class="sub">Etí asks to use the microphone. Sound stays on this phone.</span>
    </button>
    {#if screen === "failed"}
      <p class="notice" role="alert">{failure}</p>
    {/if}
  {:else if report}
    <Live
      {frame}
      offsetDb={calibration?.offsetDb ?? null}
      setup={setup ?? defaultSetup()}
      mixer={mixer ?? defaultMixer(setup ?? defaultSetup())}
      {room}
      moment={momentState}
      instruments={instrumentState}
      recognition={recognitionStatus}
      onPickMoment={pickMoment}
      onAutoMoment={autoMoment}
      onStop={stop}
      onCalibrate={() => (view = "calibrate")}
    />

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

  {/if}

  {#if developerMode}
    <Recordings bind:this={recordings} {capture} />
    {#if screen === "idle"}
      <button class="secondary" onclick={() => (view = "label")}>Label recorded clips</button>
    {/if}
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
