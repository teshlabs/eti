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
  import { Capacitor } from "@capacitor/core";
  import { browserDownload } from "./lib/report-share";
  import { capturePath, clearUsage, loadUsage, recordUsage, setUsageEnabled, shareUsage, usageEnabled, type CapturePath } from "./lib/usage-log";
  import { readDeveloperMode, writeDeveloperMode } from "./lib/developer-mode";
  import Recordings from "./Recordings.svelte";
  import Labelling from "./Labelling.svelte";
  import Calibrate from "./Calibrate.svelte";
  import Live from "./Live.svelte";
  import {
    buildReport,
    createInstrumentTracker,
    createMomentTracker,
    createServiceLog,
    createWatchdog,
    type AnalysisFrame,
    type InstrumentState,
    type MomentState,
    type ServiceLog,
    type ServiceReport,
    type ServiceSnapshot,
    type WatchdogState,
  } from "@eti/engine";
  import { onDestroy } from "svelte";
  import { readEnvironment, watchEnvironment, type EnvironmentState } from "./lib/environment";
  import { clearSession, lastSunday, listServices, loadService, loadSession, loadStaleSession, saveService, saveSession, type ServiceSummary } from "./lib/church-memory";
  import Home from "./Home.svelte";
  import Report from "./Report.svelte";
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
  type View = "main" | "about" | "calibrate" | "setup" | "mixer" | "soundcheck" | "label" | "report";

  let screen = $state<Screen>("idle");
  let report = $state<CaptureReport | null>(null);
  let failure = $state("");
  let frame = $state.raw<AnalysisFrame | null>(null);
  let numbersOpen = $state(false);
  let view = $state<View>("main");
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
      await refreshMemory(db);
      db.close();
    })
    .catch(() => {
      setup = defaultSetup();
      mixer = defaultMixer(setup);
    });

  // Church memory: past services, last Sunday's list, and a service that was running when the app last stopped.
  let services = $state<ServiceSummary[]>([]);
  let lastNotes = $state<{ startedAt: number; notes: string[] } | null>(null);
  let resumable = $state<ServiceSnapshot | null>(null);
  let reportShown = $state<ServiceReport | null>(null);

  async function refreshMemory(db: IDBDatabase): Promise<void> {
    services = await listServices(db);
    lastNotes = await lastSunday(db);
    const saved = await loadSession(db);
    resumable = saved?.snapshot ?? null;
    // A service left running days ago was never ended. Finish it into a report so it is not lost.
    const stale = await loadStaleSession(db);
    if (stale && stale.snapshot.durationSeconds >= MIN_REPORT_SECONDS) {
      await saveService(db, stale.snapshot, buildReport(stale.snapshot));
      services = await listServices(db);
      lastNotes = await lastSunday(db);
    }
    if (stale) await clearSession(db);
  }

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

  // The service so far, kept outside the Live screen so a restart of the screen or the engine does not lose it.
  let serviceLog = $state.raw<ServiceLog | null>(null);
  let startDose = $state(0);
  let restartCount = $state(0);
  let watchdogState = $state<WatchdogState>("running");
  let micBlocked = $state(false);
  let notice = $state("");
  let environment = $state.raw<EnvironmentState>(readEnvironment({ document, window, navigator }));
  let loopTimers: Array<ReturnType<typeof setInterval>> = [];
  let stopEnvironment: (() => void) | undefined;

  const nowSeconds = (): number => performance.now() / 1000;
  const SAVE_EVERY_MS = 10_000;
  const WATCH_EVERY_MS = 250;

  const watchdog = createWatchdog(() => void restartEngine());

  // Facts about the phone itself, watched from the first screen on, so Home can warn about a low battery too.
  stopEnvironment = watchEnvironment(
    {
      document,
      window,
      navigator: navigator as unknown as Parameters<typeof watchEnvironment>[0]["navigator"],
      ...(typeof window !== "undefined" && "PressureObserver" in window ? { PressureObserver: (window as unknown as { PressureObserver: NonNullable<Parameters<typeof watchEnvironment>[0]["PressureObserver"]> }).PressureObserver } : {}),
    },
    (next) => {
      const wasHidden = !environment.visible;
      environment = next;
      // Coming back to the page: the system may have suspended the audio, so wake it and give the engine a fresh start before judging it.
      if (wasHidden && next.visible && capture) {
        void capture.context?.resume().catch(() => undefined);
        watchdog.reset(nowSeconds());
      }
    },
  );
  onDestroy(() => {
    stopEnvironment?.();
    loopTimers.forEach(clearInterval);
  });

  function subscribeFrames(live: LiveCapture): void {
    stopFrames = live.onFrame((next) => {
      frame = next;
      watchdog.beat(nowSeconds());
    });
  }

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

  function stopListening(): void {
    stopFrames?.();
    stopFrames = undefined;
    stopRecognition.forEach((off) => off());
    stopRecognition = [];
    recognition?.stop();
    recognition = null;
  }

  function pickMoment(moment: Moment): void {
    momentState = momentTracker.setManual(moment, frame?.timeSeconds ?? 0);
  }
  function autoMoment(): void {
    momentState = momentTracker.clearManual(frame?.timeSeconds ?? 0);
  }

  const numbers = $derived(report ? numberRows(report) : []);

  const stageWord: Record<Stage, string> = { off: "Off", on: "On", unknown: "Not reported" };

  /** A service shorter than this is a mistaken tap, not a service, and gets no report. */
  const MIN_REPORT_SECONDS = 60;

  async function saveNow(): Promise<void> {
    if (!serviceLog) return;
    try {
      const db = await openDb();
      await saveSession(db, serviceLog.snapshot());
      db.close();
    } catch {
      // Not being able to save must not stop the listening; the next save tries again.
    }
  }

  async function start(resume: ServiceSnapshot | null = null): Promise<void> {
    screen = "asking";
    micBlocked = false;
    try {
      capture = await startCapture();
    } catch (error) {
      failure = FAILURE_MESSAGES[classifyFailure(error)];
      screen = "failed";
      return;
    }
    report = capture.report;
    // Stop on the Android notice ends the service the same way the Stop button does, so the report is made.
    capture.onUserStop?.(() => void stop());
    serviceLog = createServiceLog(Date.now());
    startDose = 0;
    if (resume) {
      serviceLog.restore(resume);
      startDose = resume.dose;
      resumable = null;
    }
    restartCount = 0;
    watchdogState = "running";
    watchdog.reset(nowSeconds());
    subscribeFrames(capture);
    screen = "live";
    void startRecognitionFor(capture);
    loopTimers.forEach(clearInterval);
    loopTimers = [
      setInterval(() => {
        // A hidden page is allowed to stop sending frames, so the engine is only judged while it is on screen.
        if (environment.visible) watchdog.check(nowSeconds());
        watchdogState = watchdog.state();
      }, WATCH_EVERY_MS),
      setInterval(() => void saveNow(), SAVE_EVERY_MS),
    ];
  }

  /** The measuring or the audio stopped. Open the microphone again and carry the service on. */
  async function restartEngine(): Promise<void> {
    stopListening();
    await recordings?.stopRecording();
    capture?.stop();
    try {
      const next = await startCapture();
      capture = next;
      next.onUserStop?.(() => void stop());
      report = next.report;
      serviceLog?.restarted();
      restartCount += 1;
      subscribeFrames(next);
      void startRecognitionFor(next);
      watchdog.restarted(nowSeconds());
      watchdogState = watchdog.state();
      void saveNow();
    } catch (error) {
      if (classifyFailure(error) === "denied") micBlocked = true;
      watchdog.failed(nowSeconds());
      watchdogState = watchdog.state();
    }
  }

  function retryListening(): void {
    micBlocked = false;
    watchdog.reset(nowSeconds());
    watchdogState = watchdog.state();
    void restartEngine();
  }

  // An error in the Live screen must not end the service: the engine and the log live here, so the screen is rebuilt on them.
  function screenFailed(_error: unknown, reset: () => void): void {
    notice = "Etí had a problem and started the screen again. Your service is kept.";
    reset();
  }

  async function setDeveloperMode(on: boolean): Promise<void> {
    // Turning it off while recording would orphan the recorder, so finish that first.
    if (!on) await recordings?.stopRecording();
    developerMode = on;
    writeDeveloperMode(localStorage, on);
  }

  /** Which microphone path this run used, for the optional numbers log. A leftover service has no capture, so the platform decides. */
  function usagePath(): CapturePath {
    if (capture) return capturePath(capture.kind, capture.report.processingOff);
    return Capacitor.isNativePlatform() ? "app-unknown" : "browser";
  }

  let usageOn = $state(false);
  let usageCount = $state(0);
  let usageMessage = $state("");

  async function refreshUsage(): Promise<void> {
    const db = await openDb();
    usageOn = await usageEnabled(db);
    usageCount = (await loadUsage(db)).length;
    db.close();
  }

  async function toggleUsage(on: boolean): Promise<void> {
    const db = await openDb();
    await setUsageEnabled(db, on);
    db.close();
    usageMessage = "";
    await refreshUsage();
  }

  async function shareUsageNumbers(): Promise<void> {
    const db = await openDb();
    const entries = await loadUsage(db);
    db.close();
    const result = await shareUsage(entries, { navigator, download: browserDownload });
    usageMessage = result === "copied" ? "Copied. Paste it where you want to send it." : result === "downloaded" ? "Saved as a file." : "";
  }

  async function deleteUsage(): Promise<void> {
    const db = await openDb();
    await clearUsage(db);
    db.close();
    usageMessage = "Deleted.";
    await refreshUsage();
  }

  async function stop(): Promise<void> {
    loopTimers.forEach(clearInterval);
    loopTimers = [];
    stopListening();
    recognitionStatus = "off";
    momentState = null;
    instrumentState = null;
    // Save the end of any recording before the microphone goes away.
    await recordings?.stopRecording();
    const path = usagePath();
    capture?.stop();
    capture = null;
    frame = null;
    report = null;
    screen = "idle";
    notice = "";

    const snapshot = serviceLog?.snapshot() ?? null;
    serviceLog = null;
    if (snapshot && snapshot.durationSeconds >= MIN_REPORT_SECONDS) {
      const built = buildReport(snapshot);
      reportShown = built;
      try {
        const db = await openDb();
        await saveService(db, snapshot, built);
        await recordUsage(db, built, path);
        await clearSession(db);
        await refreshMemory(db);
        db.close();
      } catch {
        // The report is still on screen; it can be saved with the PDF if the phone's storage is full.
      }
      view = "report";
    } else {
      try {
        const db = await openDb();
        await clearSession(db);
        db.close();
      } catch {
        // Nothing to clean up.
      }
    }
  }

  /** Finish a service that was running when the app last stopped, without listening again. */
  async function finishLeftover(): Promise<void> {
    const snapshot = resumable;
    if (!snapshot) return;
    resumable = null;
    reportShown = buildReport(snapshot);
    try {
      const db = await openDb();
      await saveService(db, snapshot, reportShown);
      await recordUsage(db, reportShown, usagePath());
      await clearSession(db);
      await refreshMemory(db);
      db.close();
    } catch {
      // Shown anyway.
    }
    view = "report";
  }

  async function openPast(id: number): Promise<void> {
    try {
      const db = await openDb();
      const stored = await loadService(db, id);
      db.close();
      if (stored) {
        reportShown = stored.report;
        view = "report";
      }
    } catch {
      // The list only shows services that were saved, so a failure here is the phone's storage; stay on Home.
    }
  }

  const micPermission = $derived<"granted" | "denied" | "unknown">(micBlocked ? "denied" : environment.micPermission);

  function onNoticeAction(id: "allow-mic" | "retry" | "put-back-done"): void {
    if (id === "allow-mic" || id === "retry") retryListening();
  }
</script>

<main>
  {#if view !== "report" && !(view === "main" && screen !== "live")}
    <header>
      <span class="brand">Tesh Labs</span>
      {#if view === "main"}
        <button class="link" onclick={() => { view = "about"; void refreshUsage(); }}>About</button>
      {/if}
    </header>
  {/if}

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
      {usageOn}
      {usageCount}
      {usageMessage}
      onUsageToggle={(on) => void toggleUsage(on)}
      onUsageShare={() => void shareUsageNumbers()}
      onUsageDelete={() => void deleteUsage()}
      onBack={() => (view = "main")}
    />
  {:else if view === "report" && reportShown}
    <Report report={reportShown} churchName={setup?.churchName ?? "My church"} onDone={() => (view = "main")} />
  {:else if screen === "idle" || screen === "failed" || screen === "asking"}
    {#if setup && mixer}
      <Home
        churchName={setup.churchName}
        mixerLine={mixer.brand === "Not sure" ? "Mixer not named" : `${mixer.brand} ${mixer.model}`}
        setupLine={setupSummary(setup)}
        {setupSaved}
        roomLine={roomStatus(room)}
        hasRoom={room !== null}
        asking={screen === "asking"}
        failure={screen === "failed" ? failure : ""}
        {services}
        {lastNotes}
        resumable={resumable !== null}
        batteryLow={environment.battery !== null && !environment.battery.charging && environment.battery.level <= 0.15}
        onSoundcheck={() => (view = "soundcheck")}
        onListen={() => void start()}
        onResume={() => void start(resumable)}
        onFinishLeftover={() => void finishLeftover()}
        onSetup={() => (view = "setup")}
        onOpenReport={(id) => void openPast(id)}
        onAbout={() => (view = "about")}
      />
    {/if}
  {:else if report}
    <svelte:boundary onerror={screenFailed}>
      <Live
        {frame}
        offsetDb={calibration?.offsetDb ?? null}
        setup={setup ?? defaultSetup()}
        mixer={mixer ?? defaultMixer(setup ?? defaultSetup())}
        {room}
        moment={momentState}
        instruments={instrumentState}
        recognition={recognitionStatus}
        log={serviceLog}
        {startDose}
        {restartCount}
        {watchdogState}
        {environment}
        {micPermission}
        onNoticeAction={onNoticeAction}
        onPickMoment={pickMoment}
        onAutoMoment={autoMoment}
        onStop={stop}
        onCalibrate={() => (view = "calibrate")}
      />
      {#snippet failed(_error, reset)}
        <section class="card" role="alert">
          <h2>Starting the screen again</h2>
          <p class="dim">Something went wrong on this screen. Your service is kept and the listening has not stopped.</p>
          <button class="primary" onclick={() => screenFailed(_error, reset)}><span class="title">Carry on</span></button>
        </section>
      {/snippet}
    </svelte:boundary>
    {#if notice}<p class="dim small" role="status">{notice}</p>{/if}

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

  {#if developerMode && view === "main"}
    <Recordings bind:this={recordings} {capture} />
    {#if screen === "idle"}
      <button class="secondary" onclick={() => (view = "label")}>Label recorded clips</button>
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
