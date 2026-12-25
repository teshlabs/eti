<script lang="ts">
  import {
    failureMessage,
    classifyFailure,
    startCapture,
    type CaptureReport,
    type LiveCapture,
  } from "./lib/capture";
  import { microphoneLine } from "./lib/readings";
  import About from "./About.svelte";
  import Settings from "./Settings.svelte";
  import { Capacitor, CapacitorHttp } from "@capacitor/core";
  import { App as CapacitorApp } from "@capacitor/app";
  import { Banner, Button, Shell, State, toast, type TabId } from "./ui";
  import LearnCatalog from "./LearnCatalog.svelte";
  import ReportsList from "./ReportsList.svelte";
  import Learn from "./Learn.svelte";
  import type { LearnTopic } from "./lib/learn";
  import { closeTopOverlay, overlayCount, resolveBack, setOverlayOpened } from "./lib/back-stack";
  import { installHistoryBack, rearmHistoryBack } from "./lib/history-back";
  import { BAR_TABS, backStepFor, type View } from "./lib/navigation";
  import { saveFile } from "./lib/share-file";
  import { clearWrong, loadWrong, recordWrong, shareWrong, type WrongEntry } from "./lib/wrong-log";
  import { capturePath, clearUsage, loadUsage, recordUsage, setUsageEnabled, shareUsage, usageEnabled, type CapturePath } from "./lib/usage-log";
  import { readBalanceAdvice, writeBalanceAdvice } from "./lib/balance-advice";
  import { readBalanceMethod, writeBalanceMethod } from "./lib/balance-method";
  import { readDeveloperMode, writeDeveloperMode } from "./lib/developer-mode";
  import Recordings from "./Recordings.svelte";
  import Labelling from "./Labelling.svelte";
  import Review from "./Review.svelte";
  import Live from "./Live.svelte";
  import {
    buildReport,
    createInstrumentTracker,
    createMomentTracker,
    createServiceLog,
    createWatchdog,
    roomLimitAdvice,
    ROOM_LIMIT_WINDOW,
    type AnalysisFrame,
    type BalanceReading,
    type InstrumentState,
    type MomentState,
    type ServiceLog,
    type ServiceProblems,
    type ServiceReport,
    type ServiceSnapshot,
    type VoiceLevelReading,
    type WatchdogState,
  } from "@eti/engine";
  import { onDestroy } from "svelte";
  import { readEnvironment, watchEnvironment, type EnvironmentState } from "./lib/environment";
  import { clearSession, lastSunday, listServices, recentProblems, loadService, loadSession, loadStaleSession, saveService, saveSession, type ServiceSummary } from "./lib/church-memory";
  import { deleteSetupRow, listSetups } from "./lib/setup-store";
  import { newSetup, type Setup as SavedSetup } from "./lib/setups";
  import { createAccountService, localTokenStore, type AccountService } from "./lib/accounts/service";
  import { accountsUrl, createRemote } from "./lib/accounts/remote";
  import { createIdbStore } from "./lib/accounts/idb-store";
  import { composeSetup } from "./lib/accounts/migrate";
  import type { Account, Venue } from "./lib/accounts/types";
  import Gate from "./Gate.svelte";
  import Intro from "./Intro.svelte";
  import { prefersReducedMotion } from "./ui/motion";
  import Home from "./Home.svelte";
  import Report from "./Report.svelte";
  import { WHOLE_EAR_STEADY, createSteadyHearing, frameFromScores, voiceGapDb, type Activity, type InstrumentFrame, type Moment } from "@eti/ml";
  import { startWholeEar, wholeEarSwitchOn, type WholeEarRun } from "./lib/whole-ear";
  import { steadyHearingOn } from "./lib/steady-switch";
  import { startRecognition, type Recognition, type RecognitionStatus } from "./lib/recognition";
  import { splitterSwitchOn } from "./lib/splitter-switch";
  import type { Splitter } from "./lib/splitter";
  import type { CalibrationRecord } from "./lib/calibration";
  import { openDb } from "./lib/db";
  import Setup from "./Setup.svelte";
  import Mixer from "./Mixer.svelte";
  import Soundcheck from "./Soundcheck.svelte";
  import { defaultInputs, inputSummary } from "./lib/setup";
  import { readShowNumbers, writeShowNumbers } from "./lib/show-numbers";
  import { defaultMixer, fitFeeds, mixerLine as mixerLineOf, profileFor, reconcileChannels, stageMonitorCount, type MixerRecord } from "./lib/mixer-setup";
  import { roomStatus, type RoomRecord } from "./lib/room-store";
  import { CapacitorUpdater } from "@capgo/capacitor-updater";
  import { checkForUpdate, nativeManifestFetcher } from "./lib/self-update";
  import { describeLastChecked, describeOutcome, readLastChecked, shouldCheckOnResume, writeLastChecked } from "./lib/update-status";
  import { UPDATE_MANIFEST_URL, UPDATE_ORIGIN } from "./lib/update-origin";
  import { processingSentence, STAGES, stageText } from "./lib/processing-words";
  import { createAlerts, readAlertPrefs, writeAlertPrefs, type AlertPrefs } from "./lib/alerts";
  import { alertNoticesEnabled, alertsNativeReady, deviceAlertDeps, previewAlert } from "./lib/alert-device";
  import { primeChime } from "./lib/chime";
  import { setHapticsEnabled } from "./lib/haptics";
  type Screen = "idle" | "asking" | "live" | "failed";

  let screen = $state<Screen>("idle");
  let report = $state<CaptureReport | null>(null);
  let failure = $state("");
  let frame = $state.raw<AnalysisFrame | null>(null);
  // One switch for the whole phone, kept in local storage so an engineer sets it once.
  let showNumbers = $state(readShowNumbers(localStorage));
  function setShowNumbers(on: boolean): void {
    showNumbers = on;
    writeShowNumbers(localStorage, on);
  }
  // Vibration and the alert sound, set in Settings. Vibration off also silences every tap buzz.
  const savedAlertPrefs = readAlertPrefs(localStorage);
  let alertPrefs = $state<AlertPrefs>(savedAlertPrefs);
  setHapticsEnabled(savedAlertPrefs.vibration);
  // Whether Android shows Etí's notices; read when Settings opens, null where it cannot be known.
  let noticesEnabled = $state<boolean | null>(null);
  let alertTried = $state("");
  function changeAlertPrefs(next: AlertPrefs): void {
    alertPrefs = next;
    alertTried = "";
    writeAlertPrefs(localStorage, next);
    setHapticsEnabled(next.vibration);
    if (next.sound === "away") primeChime();
  }
  // While the phone's own chime plays, frames are not shown or logged, so Etí never measures itself.
  let holdUntil = 0;
  const alerts = createAlerts(deviceAlertDeps(() => alertPrefs, (until) => (holdUntil = until)));
  async function tryAlert(): Promise<void> {
    const did = await previewAlert(alertPrefs);
    alertTried = did === "nothing" ? "This phone has nothing to vibrate with." : "";
  }
  const alertNote = $derived.by(() => {
    if (alertTried) return alertTried;
    if (!Capacitor.isNativePlatform()) return "In a browser Etí can only vibrate, and only while it is open.";
    if (!alertsNativeReady()) return "While Etí is listening it can buzz and chime with the phone put away. A notice on the lock screen comes with the next app install.";
    if (noticesEnabled === false) return "Android has notices turned off for Etí, so a phone that is put away cannot be alerted. Turn them on in the phone's Settings, Apps, Etí, Notifications.";
    return "";
  });
  let view = $state<View>("main");
  // Which floating tab is lit. Kept separate from `view` so a screen reached from inside another tab
  // (About from Home, a report from its own card) does not silently steal the tab bar's highlight.
  let tab = $state<TabId>("live");
  // True for the one transition right after it, so the shell slides the new screen in from the
  // correct side and reverses it going back; set by go() and goBack(), never read anywhere else.
  let navBack = $state(false);
  // Which report screen should return to: the one Home's own card opens, or the Reports tab's list.
  let reportOrigin = $state<"home" | "reports">("home");
  // The topic open from the Learn tab's catalog, kept apart from Live's own in-context Learn state.
  let catalogTopic = $state<LearnTopic | null>(null);

  /** Navigate forward, into a screen one level deeper. */
  function go(next: View): void {
    navBack = false;
    view = next;
  }
  /** Navigate back, one level up (or to a sibling, when a flow restarts fresh). */
  function goBack(next: View): void {
    navBack = true;
    view = next;
  }
  /** A tab-bar destination: switches the lit tab and goes to that tab's own top screen. */
  function goTab(id: TabId, next: View): void {
    tab = id;
    go(next);
  }
  function selectTab(id: TabId): void {
    if (id === tab) return;
    if (id === "live") goTab("live", "main");
    else if (id === "setup") goTab("setup", current ? "setup" : "main");
    else if (id === "learn") goTab("learn", "learn");
    else if (id === "reports") goTab("reports", "reports");
    else openSettings();
  }
  function openSettings(): void {
    goTab("settings", "settings");
    void refreshUsage();
    void alertNoticesEnabled().then((on) => (noticesEnabled = on));
  }
  function openCatalogTopic(topic: LearnTopic): void {
    catalogTopic = topic;
    go("learnTopic");
  }
  /** What the hardware back button (and the Android back gesture) does, in order: close an open sheet
      or dialog, pop a pushed screen, return a non-Live tab to the first tab. Only at the first tab's
      root does it minimise, never exit, so listening carries on in the foreground service. */
  function backStep(): "handled" | "at-root" {
    const action = resolveBack({ overlays: overlayCount(), view, tab, reportOrigin });
    if (action.kind === "overlay") closeTopOverlay();
    else if (action.kind === "step") {
      if (action.step.tab) goTab(action.step.tab, action.step.view);
      else goBack(action.step.view);
    } else if (action.kind === "first-tab") goTab("live", "main");
    else return "at-root";
    return "handled";
  }
  function hardwareBack(): void {
    if (backStep() === "at-root") void CapacitorApp.minimizeApp();
  }
  // Every place Etí listens in is a saved setup; the current one is what Live, Soundcheck and Report use.
  let setups = $state<SavedSetup[]>([]);
  let current = $state<SavedSetup | null>(null);
  const setup = $derived(current?.inputs ?? null);
  const mixer = $derived<MixerRecord | null>(current?.mixer ?? null);
  const room = $derived<RoomRecord | null>(current?.room ?? null);
  const calibration = $derived<CalibrationRecord | null>(current?.calibration ?? null);
  const setupSaved = $derived(current?.configured ?? false);

  // Accounts, venues and setups. `setups` is the setups of the current venue, each put back together
  // with its venue (room, calibration, kind) into the one shape every screen already reads.
  type Phase = "loading" | "gate" | "ready";
  let phase = $state<Phase>("loading");
  // The opening plays once per cold start, over whatever loads underneath it.
  let intro = $state(!prefersReducedMotion());
  let svc = $state.raw<AccountService | null>(null);
  let account = $state.raw<Account | null>(null);
  let venues = $state.raw<Venue[]>([]);
  let venue = $state.raw<Venue | null>(null);
  let storageProblem = $state("");

  async function loadLanding(): Promise<boolean> {
    if (!svc) return false;
    const land = await svc.landing();
    account = await svc.currentAccount();
    venues = await svc.venues();
    // Every change to venues and setups ends here, so this is where they are sent to the other phones.
    syncSoon();
    if (!land) return false;
    venue = land.venue;
    setups = (await svc.setupsOf(land.venue.id)).map((s) => composeSetup(land.venue, s));
    current = land.composed;
    return true;
  }

  async function boot(): Promise<void> {
    try {
      const db = await openDb();
      // With no accounts server in this build, accounts stay on this phone exactly as before.
      const serverUrl = accountsUrl(import.meta.env as Record<string, string | undefined>);
      const service = createAccountService({
        store: createIdbStore(db),
        remote: serverUrl ? createRemote(serverUrl) : null,
        tokens: localTokenStore(localStorage),
        syncStorage: localStorage,
      });
      svc = service;
      // Setups saved before accounts existed come in once, under whoever is using the phone; ids are kept so past services still match.
      await service.importSetups(await listSetups(db));
      if (!(await service.welcomed()) || !(await loadLanding())) {
        phase = "gate";
        return;
      }
      phase = "ready";
      syncSoon(0);
      const refreshDb = await openDb();
      await refreshMemory(refreshDb);
      refreshDb.close();
    } catch {
      // Storage is full or blocked. Etí still works for this visit, and says so.
      storageProblem = "This phone would not let Etí save. It works for now, but nothing will be kept.";
      current = newSetup();
      setups = [current];
      phase = "ready";
    }
  }
  void boot();

  async function gateDone(createdVenue: boolean): Promise<void> {
    if (await loadLanding()) {
      // Whoever comes in starts at Home, not on whatever screen the last person left open.
      tab = "live";
      view = "main";
      phase = "ready";
      syncSoon(0);
      const db = await openDb();
      await refreshMemory(db);
      db.close();
      // A brand-new venue goes straight into Setup for its first setup.
      if (createdVenue && current && !current.configured) goTab("setup", "setup");
    } else phase = "gate";
  }

  /**
   * Settings sync with the accounts server, for a signed-in account. It runs shortly after a change,
   * on opening and on coming back to the app; a failure is silent and the next change tries again.
   * Venues and setups only: recordings and services never leave the phone.
   */
  let syncTimer: ReturnType<typeof setTimeout> | undefined;
  let syncing = false;
  let lastSynced = $state(0);
  function syncSoon(delayMs = 3000): void {
    if (!svc?.serverReady()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => void syncNow(), delayMs);
  }
  async function syncNow(): Promise<void> {
    if (!svc || syncing) return;
    syncing = true;
    try {
      const result = await svc.syncNow();
      if (result) {
        lastSynced = Date.now();
        // Something came from another phone. Show it, unless a service is running, so nothing moves under the volunteer.
        if ((result.pulled > 0 || result.keptBoth > 0) && !capture) await loadLanding();
      }
    } catch {
      // The phone's own copy is untouched; the next change or visit tries again.
    } finally {
      syncing = false;
    }
  }
  const onVisible = (): void => {
    if (document.visibilityState === "visible" && phase === "ready") syncSoon(0);
  };
  document.addEventListener("visibilitychange", onVisible);
  onDestroy(() => {
    document.removeEventListener("visibilitychange", onVisible);
    clearTimeout(syncTimer);
  });

  // Church memory: past services, last Sunday's list, and a service that was running when the app last stopped.
  let services = $state<ServiceSummary[]>([]);
  let lastNotes = $state<{ startedAt: number; notes: string[] } | null>(null);
  let recentTallies = $state<ServiceProblems[]>([]);
  // Derived, so a new room check changes the note straight away without waiting for another service.
  const roomNote = $derived(roomLimitAdvice(room?.summary ?? null, recentTallies)?.sentence ?? "");
  let resumable = $state<ServiceSnapshot | null>(null);
  let reportShown = $state<ServiceReport | null>(null);

  async function refreshMemory(db: IDBDatabase): Promise<void> {
    const id = current?.id;
    services = await listServices(db, id);
    lastNotes = await lastSunday(db, id);
    recentTallies = await recentProblems(db, id, ROOM_LIMIT_WINDOW);
    const saved = await loadSession(db);
    // A running service belongs to the setup it was started in; another setup does not offer to pick it up.
    resumable = saved && (saved.setupId === undefined || saved.setupId === id) ? saved.snapshot : null;
    // A service left running days ago was never ended. Finish it into a report so it is not lost.
    const stale = await loadStaleSession(db);
    if (stale && stale.snapshot.durationSeconds >= MIN_REPORT_SECONDS) {
      await saveService(db, stale.snapshot, buildReport(stale.snapshot), stale.setupId ?? id);
      services = await listServices(db, id);
      lastNotes = await lastSunday(db, id);
      recentTallies = await recentProblems(db, id, ROOM_LIMIT_WINDOW);
    }
    if (stale) await clearSession(db);
  }

  /** Keep the current setup in the list and save it. A failure to save must not stop the volunteer from working; the next change tries again. */
  function commit(next: SavedSetup): void {
    const stamped = { ...next, updatedAt: Date.now() };
    current = stamped;
    setups = setups.map((s) => (s.id === stamped.id ? stamped : s));
    // `current` is deep reactive state; IndexedDB cannot clone a reactive proxy, so what is saved is a plain copy.
    void svc
      ?.saveComposed($state.snapshot(stamped) as SavedSetup)
      .then(() => syncSoon())
      .catch(() => {
        storageProblem = "This phone would not let Etí save that change. It will try again with the next one.";
      });
  }

  function changeSetup(next: SavedSetup): void {
    commit({ ...next, configured: true, inputs: { ...next.inputs, updatedAt: Date.now() } });
  }

  function changeMixer(next: MixerRecord): void {
    if (!current) return;
    const merged = { ...next, updatedAt: Date.now() };
    merged.profileId = profileFor(merged).id;
    commit({ ...current, configured: true, mixer: merged });
  }

  // Going from step 1 to step 2 brings the channel list in line with the inputs, keeping renames.
  function toMixer(): void {
    if (current) changeMixer({ ...current.mixer, channels: reconcileChannels(current.mixer.channels, current.inputs), monitorFeeds: fitFeeds(current.mixer.monitorFeeds, stageMonitorCount(current.inputs), profileFor(current.mixer)) });
    go("mixer");
  }

  function changeRoom(next: RoomRecord): void {
    if (current) commit({ ...current, room: next });
  }

  function changeCalibration(record: CalibrationRecord): void {
    if (current) commit({ ...current, calibration: record });
  }

  async function switchTo(id: string): Promise<void> {
    const target = setups.find((s) => s.id === id);
    if (!target || !svc || !venue) return;
    current = target;
    try {
      await svc.select({ venueId: venue.id, setupId: id });
      const db = await openDb();
      await refreshMemory(db);
      db.close();
    } catch {
      // The setup is open on screen; its choice is remembered the next time it saves.
    }
  }

  async function switchVenue(venueId: string, setupId?: string): Promise<void> {
    if (!svc) return;
    const target = (await svc.setupsOf(venueId))[0];
    const chosen = setupId ?? target?.id;
    if (!chosen) return;
    await svc.select({ venueId, setupId: chosen });
    await loadLanding();
    const db = await openDb();
    await refreshMemory(db);
    db.close();
    goTab("live", "main");
  }

  /** Delete every service filed under these setups, the same cleanup deleting one setup always did. */
  async function forgetServices(setupIds: string[]): Promise<void> {
    const db = await openDb();
    for (const id of setupIds) await deleteSetupRow(db, id);
    db.close();
  }

  function addSetup(name: string): void {
    if (!svc || !venue) return;
    void svc.createSetup(venue.id, name).then(async (made) => {
      await loadLanding();
      await switchTo(made.id);
      goTab("setup", "setup");
    });
  }

  function renameCurrent(id: string, name: string): void {
    void svc?.renameSetup(id, name).then(() => loadLanding());
  }

  function copySetup(id: string): void {
    void svc?.duplicateSetup(id).then(async (copy) => {
      await loadLanding();
      await switchTo(copy.id);
    });
  }

  async function removeSetup(id: string): Promise<void> {
    if (!svc) return;
    try {
      await svc.deleteSetup(id);
      await forgetServices([id]);
    } catch {
      return;
    }
    await loadLanding();
  }

  async function addVenue(name: string, kind: Venue["kind"]): Promise<void> {
    if (!svc) return;
    await svc.createVenue({ name, kind });
    await loadLanding();
    goTab("setup", "setup");
  }
  async function removeVenue(venueId: string): Promise<void> {
    if (!svc) return;
    const ids = (await svc.setupsOf(venueId)).map((s) => s.id);
    await svc.deleteVenue(venueId);
    await forgetServices(ids);
    if (!(await loadLanding())) phase = "gate";
  }
  async function signOutNow(): Promise<void> {
    await svc?.signOut();
    phase = "gate";
  }
  async function deleteAccountNow(): Promise<void> {
    if (!svc) return;
    const ids: string[] = [];
    for (const v of venues) ids.push(...(await svc.setupsOf(v.id)).map((s) => s.id));
    try {
      await svc.deleteAccount();
    } catch (error) {
      // Offline: the account is kept whole, here and on the server, and the reason is shown on the same screen.
      storageProblem = error instanceof Error ? error.message : "Etí could not delete the account. Try again.";
      return;
    }
    await forgetServices(ids);
    phase = "gate";
  }
  let developerMode = $state(readDeveloperMode(localStorage));
  let balanceAdvice = $state(readBalanceAdvice(localStorage));
  let balanceMethod = $state(readBalanceMethod(localStorage));

  let capture = $state<LiveCapture | null>(null);
  let recordings: ReturnType<typeof Recordings> | undefined = $state();
  let stopFrames: (() => void) | undefined;

  // Recognition is extra help on top of the meters. If it cannot start, everything else keeps working.
  let recognition: Recognition | null = null;
  let recognitionStatus = $state<RecognitionStatus | "off">("off");
  let momentState = $state.raw<MomentState | null>(null);
  let instrumentState = $state.raw<InstrumentState[] | null>(null);
  /** The level reader's latest reading of the singer against the band, from the ear's own file. */
  let voiceLevel = $state.raw<VoiceLevelReading | null>(null);
  let heardFrame = $state.raw<InstrumentFrame | null>(null);
  // What the Hearing panel shows: the same frames held steady, so parts do not flicker in and out.
  let shownFrame = $state.raw<InstrumentFrame | null>(null);
  const momentTracker = createMomentTracker();
  const instrumentTracker = createInstrumentTracker();
  const steadyHearing = createSteadyHearing();
  const steadyOn = steadyHearingOn(typeof localStorage === "undefined" ? null : localStorage);
  let stopRecognition: Array<() => void> = [];
  // The retrained ear (lib/whole-ear.ts). Once it gives readings, the part list comes from it; the
  // recogniser still gives the moment and says whether the room holds music at all.
  let wholeEar: WholeEarRun | null = null;
  let wholeEarHeard = false;
  let lastActivity: Activity | undefined;
  const wholeEarSteady = createSteadyHearing(WHOLE_EAR_STEADY);
  // The light splitter, only when its switch is on (lib/splitter.ts); its balance is used when no band was taught.
  let splitter: Splitter | null = null;
  let builtIn = $state<BalanceReading | null>(null);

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
  let stopBackButton: (() => void) | undefined;
  if (Capacitor.isNativePlatform()) {
    // In the Android app the back gesture and the hardware back button both fire this.
    void CapacitorApp.addListener("backButton", hardwareBack).then((h) => (stopBackButton = () => h.remove()));
    // A return to the app is the other moment to look for an update; checkForUpdates itself stays
    // off the network while a service is being listened to.
    void CapacitorApp.addListener("resume", () => {
      if (!updateChecking && shouldCheckOnResume(updateLastChecked, new Date())) void checkForUpdates();
    });
  } else if (typeof window !== "undefined") {
    // In Chrome and the installed web app, back walks the page's history instead; a guard entry
    // turns each press into one of Etí's own back steps, and only a second back at Live leaves.
    stopBackButton = installHistoryBack(window, backStep, () => toast("Press back again to leave Etí."));
    setOverlayOpened(() => rearmHistoryBack(window));
  }
  // Every move away from Live's top puts the guard back, so back after a warning is caught again.
  $effect(() => {
    void view;
    void tab;
    if (!Capacitor.isNativePlatform() && typeof window !== "undefined") rearmHistoryBack(window);
  });

  onDestroy(() => {
    stopEnvironment?.();
    loopTimers.forEach(clearInterval);
    stopBackButton?.();
  });

  function subscribeFrames(live: LiveCapture): void {
    stopFrames = live.onFrame((next) => {
      if (Date.now() >= holdUntil) frame = next;
      watchdog.beat(nowSeconds());
    });
  }

  async function startRecognitionFor(live: LiveCapture): Promise<void> {
    momentTracker.reset();
    instrumentTracker.reset();
    steadyHearing.reset();
    wholeEarSteady.reset();
    wholeEarHeard = false;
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
        lastActivity = summary.instrumentFrame.heard;
        if (wholeEarHeard) return;
        instrumentState = instrumentTracker.update(summary.timeSeconds, summary.instrumentFrame);
        heardFrame = summary.instrumentFrame;
        shownFrame = steadyOn ? steadyHearing.update(summary.instrumentFrame) : summary.instrumentFrame;
      }),
    ];
    if (wholeEarSwitchOn(localStorage)) void startWholeEarFor(live);
    if (splitterSwitchOn(localStorage)) void startSplitterFor(live);
  }

  async function startWholeEarFor(live: LiveCapture): Promise<void> {
    try {
      wholeEar = await startWholeEar(live);
    } catch {
      return;
    }
    stopRecognition.push(
      wholeEar.onScores((scores, timeSeconds, config, levels) => {
        wholeEarHeard = true;
        // The recogniser's room gate still decides whether there is music at all: in room noise or
        // silence the ear's readings (each brought up to full level) name nothing.
        const music = lastActivity === undefined || lastActivity === "music";
        const read = music ? frameFromScores(scores, config, timeSeconds) : { ...frameFromScores([], config, timeSeconds), unknown: false };
        const next: InstrumentFrame = { ...read, ...(lastActivity ? { heard: lastActivity } : {}) };
        instrumentState = instrumentTracker.update(timeSeconds, next);
        heardFrame = next;
        shownFrame = wholeEarSteady.update(next);
        // Stamped on the engine's clock, not the ear's, so the engine can tell a fresh reading from a stale one.
        const gap = music && levels && config.levels ? voiceGapDb(levels, config.levels) : null;
        voiceLevel = gap === null || !config.levels ? null : { gapDb: gap, buriedBelowDb: config.levels.voiceBuriedBelowDb, timeSeconds: frame?.timeSeconds ?? 0 };
      }),
    );
  }

  async function startSplitterFor(live: LiveCapture): Promise<void> {
    builtIn = null;
    // Loaded only when the switch is on.
    let lib: typeof import("./lib/splitter");
    try {
      lib = await import("./lib/splitter");
      splitter = await lib.startSplitter(live);
    } catch {
      return;
    }
    const running = splitter;
    stopRecognition.push(
      running.onReading(() => {
        const readings = running.readings();
        // A moment the volunteer picked or the recogniser confirmed leads; else the splitter's own, when it is sure.
        const settled = momentState?.status === "confirmed" || momentState?.status === "manual" ? momentState.moment : null;
        builtIn = lib.builtInBalance(readings, settled ?? lib.momentFrom(readings));
      }),
    );
  }

  function stopListening(): void {
    stopFrames?.();
    stopFrames = undefined;
    stopRecognition.forEach((off) => off());
    stopRecognition = [];
    recognition?.stop();
    recognition = null;
    wholeEar?.stop();
    wholeEar = null;
    wholeEarHeard = false;
    voiceLevel = null;
    splitter?.stop();
    splitter = null;
    builtIn = null;
  }

  function pickMoment(moment: Moment): void {
    momentState = momentTracker.setManual(moment, frame?.timeSeconds ?? 0);
  }
  function autoMoment(): void {
    momentState = momentTracker.clearManual(frame?.timeSeconds ?? 0);
  }



  /** A service shorter than this is a mistaken tap, not a service, and gets no report. */
  const MIN_REPORT_SECONDS = 60;

  async function saveNow(): Promise<void> {
    if (!serviceLog) return;
    try {
      const db = await openDb();
      await saveSession(db, serviceLog.snapshot(), Date.now(), current?.id);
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
      failure = failureMessage(error);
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
    // A new service starts with no alert waits carried over from the last one.
    alerts.reset();
    holdUntil = 0;
    // Start is a tap, which is when Android lets the web code open the sound output for a later chime.
    if (alertPrefs.sound === "away") primeChime();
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

  let wrongCount = $state(0);

  async function refreshUsage(): Promise<void> {
    const db = await openDb();
    usageOn = await usageEnabled(db);
    usageCount = (await loadUsage(db)).length;
    wrongCount = (await loadWrong(db)).length;
    db.close();
  }

  async function keepWrong(entry: WrongEntry): Promise<void> {
    const db = await openDb();
    wrongCount = await recordWrong(db, entry);
    db.close();
  }

  async function shareWrongLog(): Promise<void> {
    const db = await openDb();
    const entries = await loadWrong(db);
    db.close();
    const result = await shareWrong(entries, { navigator, download: saveFile });
    usageMessage = result === "copied" ? "Copied. Paste it where you want to send it." : result === "downloaded" ? "Saved as a file." : "";
  }

  async function deleteWrongLog(): Promise<void> {
    const db = await openDb();
    await clearWrong(db);
    db.close();
    usageMessage = "Deleted.";
    await refreshUsage();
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
    const result = await shareUsage(entries, { navigator, download: saveFile });
    usageMessage = result === "copied" ? "Copied. Paste it where you want to send it." : result === "downloaded" ? "Saved as a file." : "";
  }

  async function deleteUsage(): Promise<void> {
    const db = await openDb();
    await clearUsage(db);
    db.close();
    usageMessage = "Deleted.";
    await refreshUsage();
  }

  // The self-updating web bundle: on a plain web build there is nothing to update (the page
  // served is already the latest), so all of this stays inert off the native app.
  let updateBundleVersion = $state("builtin");
  let updateLastChecked = $state<string | null>(Capacitor.isNativePlatform() ? readLastChecked(localStorage) : null);
  let updateMessage = $state("");
  let updateNativeVersion = $state("");
  let updateChecking = $state(false);

  async function refreshUpdateInfo(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    const { bundle, native } = await CapacitorUpdater.current();
    // Built-in code is shown by its dated version too, so About matches what the check compares.
    updateBundleVersion = bundle.id === "builtin" ? __BUNDLE_VERSION__ : bundle.version;
    updateNativeVersion = native;
  }

  /** Checked once when the app opens, and again from About's "Check now"; never on a timer, and
   * never while a service is being listened to (checkForUpdate itself skips the network call then,
   * read fresh here each time so a check started from About reflects the session's true state). */
  async function checkForUpdates(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    updateChecking = true;
    const result = await checkForUpdate({
      manifestUrl: UPDATE_MANIFEST_URL,
      trustedOrigin: UPDATE_ORIGIN,
      isListening: recognitionStatus !== "off",
      fetchManifest: nativeManifestFetcher(CapacitorHttp),
      updater: CapacitorUpdater,
      builtinVersion: __BUNDLE_VERSION__,
    });
    updateMessage = describeOutcome(result);
    if (result.outcome !== "deferred-listening") {
      updateLastChecked = new Date().toISOString();
      writeLastChecked(localStorage, updateLastChecked);
    }
    await refreshUpdateInfo();
    updateChecking = false;
  }

  void refreshUpdateInfo();
  void checkForUpdates();

  async function stop(): Promise<void> {
    loopTimers.forEach(clearInterval);
    loopTimers = [];
    stopListening();
    recognitionStatus = "off";
    momentState = null;
    instrumentState = null;
    heardFrame = null;
    shownFrame = null;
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
        await saveService(db, snapshot, built, current?.id);
        await recordUsage(db, built, path);
        await clearSession(db);
        await refreshMemory(db);
        db.close();
      } catch {
        // The report is still on screen; it can be saved with the PDF if the phone's storage is full.
      }
      reportOrigin = "home";
      go("report");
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
      await saveService(db, snapshot, reportShown, current?.id);
      await recordUsage(db, reportShown, usagePath());
      await clearSession(db);
      await refreshMemory(db);
      db.close();
    } catch {
      // Shown anyway.
    }
    reportOrigin = "home";
    go("report");
  }

  async function openPast(id: number, origin: "home" | "reports" = "home"): Promise<void> {
    try {
      const db = await openDb();
      const stored = await loadService(db, id);
      db.close();
      if (stored) {
        reportShown = stored.report;
        reportOrigin = origin;
        go("report");
      }
    } catch {
      // The list only shows services that were saved, so a failure here is the phone's storage; stay on Home.
    }
  }

  const micPermission = $derived<"granted" | "denied" | "unknown">(micBlocked ? "denied" : environment.micPermission);

  function onNoticeAction(id: "allow-mic" | "retry" | "put-back-done"): void {
    if (id === "allow-mic" || id === "retry") retryListening();
  }

  // The tab bar only shows at each tab's own top screen; a pushed detail screen hides it.
  // Setup is a pushed, step-by-step wizard (its own back chevron, step dots, and a fixed
  // bottom bar of its own), not a tab's resting root, so the floating tab bar stays hidden there.
  const showTabs = $derived(view === "main" || view === "learn" || view === "reports" || view === "settings");
  // Always the same four tabs. Setup is a once-in-a-while change, one tap away on Home's corner,
  // in Live's sheet and in Settings.
  const tabs = BAR_TABS;
</script>

{#if phase === "gate" && svc}
  <Gate {svc} hasVenue={venues.length > 0} onDone={(created) => void gateDone(created)} />
{:else if phase === "loading"}
  <div class="boot" aria-busy="true" aria-label="Opening Etí"></div>
{:else}
<Shell {tab} pushKey={view} back={navBack} {showTabs} {tabs} onTab={selectTab}>
<main>
  {#if view === "setup" && current}
    <Setup value={current as SavedSetup} onChange={changeSetup} onNext={toMixer} onBack={() => goTab("live", "main")} />
  {:else if view === "mixer" && mixer}
    <Mixer value={mixer} onChange={changeMixer} onNext={() => go("soundcheck")} onBack={() => goBack("setup")} />
  {:else if view === "soundcheck"}
    <Soundcheck
      saved={room}
      onResult={changeRoom}
      onStartListening={() => {
        goTab("live", "main");
        void start();
      }}
      onTeach={() => go("teach")}
      onBack={() => goBack("mixer")}
    />
  {:else if view === "teach" && mixer && current}
    <!-- Loaded when opened: rarely used screens stay out of the first paint. -->
    {#await import("./Teach.svelte") then teachScreen}
    <teachScreen.default
      {mixer}
      saved={current.balance}
      onDone={(templates) => {
        commit({ ...(current as SavedSetup), balance: templates });
        goTab("live", "main");
      }}
      onBack={() => goBack("main")}
    />
    {/await}
  {:else if view === "label" && developerMode}
    <Labelling onBack={() => goBack("main")} />
  {:else if view === "review" && developerMode}
    <Review onBack={() => goBack("about")} />
  {:else if view === "calibrate"}
    <!-- Loaded when opened: rarely used screens stay out of the first paint. -->
    {#await import("./Calibrate.svelte") then calibrateScreen}
    <calibrateScreen.default
      current={calibration}
      onSaved={(record) => {
        changeCalibration(record);
        goBack(tab === "settings" ? "settings" : "main");
      }}
      onBack={() => goBack(tab === "settings" ? "settings" : "main")}
    />
    {/await}
  {:else if view === "learn"}
    <LearnCatalog onOpen={openCatalogTopic} />
  {:else if view === "learnTopic" && catalogTopic}
    <Learn topic={catalogTopic} backLabel="Back to Learn" onBack={() => goBack("learn")} />
  {:else if view === "reports"}
    <ReportsList {services} onOpen={(id) => void openPast(id, "reports")} />
  {:else if view === "profile" && svc}
    {#await import("./Profile.svelte") then profileScreen}
    <profileScreen.default
      {account}
      {venues}
      currentVenueId={venue?.id ?? ""}
      {storageProblem}
      onSwitchVenue={(id) => void switchVenue(id)}
      onAddVenue={(name, kind) => void addVenue(name, kind)}
      onRenameVenue={(id, name) => void svc?.renameVenue(id, name).then(() => loadLanding())}
      onCopyVenue={(id) => void svc?.duplicateVenue(id).then(() => loadLanding())}
      onDeleteVenue={(id) => void removeVenue(id)}
      onSignOut={() => void signOutNow()}
      onDeleteAccount={() => void deleteAccountNow()}
      onSignIn={() => (phase = "gate")}
      setupName={current?.name ?? ""}
      onEditSetup={current ? () => goTab("setup", "setup") : undefined}
      onBack={() => goBack(tab === "settings" ? "settings" : "main")}
    />
    {/await}
  {:else if view === "about"}
    <About
      version={__APP_VERSION__}
      {developerMode}
      {balanceAdvice}
      onBalanceAdvice={(on) => {
        balanceAdvice = on;
        writeBalanceAdvice(localStorage, on);
      }}
      {balanceMethod}
      onBalanceMethod={(m) => {
        balanceMethod = m;
        writeBalanceMethod(localStorage, m);
      }}
      onEnableDeveloper={() => void setDeveloperMode(true)}
      onDisableDeveloper={() => void setDeveloperMode(false)}
      onReview={() => go("review")}
      isNative={Capacitor.isNativePlatform()}
      onBack={() => goBack("settings")}
    />
  {:else if view === "settings"}
    <Settings
      {account}
      venueName={venue?.name ?? ""}
      onProfile={() => go("profile")}
      setupName={current?.name ?? ""}
      {setupSaved}
      onSetup={() => goTab("setup", "setup")}
      roomLine={roomStatus(room)}
      onRoomCheck={() => goTab("setup", "soundcheck")}
      calibrated={calibration !== null}
      onCalibrate={() => go("calibrate")}
      {alertPrefs}
      onAlertPrefs={changeAlertPrefs}
      onTryAlert={() => void tryAlert()}
      {alertNote}
      {showNumbers}
      onShowNumbers={setShowNumbers}
      isNative={Capacitor.isNativePlatform()}
      updateVersion={updateBundleVersion}
      nativeVersion={updateNativeVersion}
      updateChecked={describeLastChecked(updateLastChecked, new Date())}
      {updateMessage}
      {updateChecking}
      onCheckUpdate={() => void checkForUpdates()}
      {usageOn}
      {usageCount}
      {usageMessage}
      onUsageToggle={(on) => void toggleUsage(on)}
      onUsageShare={() => void shareUsageNumbers()}
      onUsageDelete={() => void deleteUsage()}
      {wrongCount}
      onWrongShare={() => void shareWrongLog()}
      onWrongDelete={() => void deleteWrongLog()}
      version={__APP_VERSION__}
      onAbout={() => go("about")}
    />
  {:else if view === "report" && reportShown}
    <Report
      report={reportShown}
      churchName={current?.name ?? "My church"}
      venue={current?.venue ?? "church"}
      onDone={() => goBack(reportOrigin === "reports" ? "reports" : "main")}
    />
  {:else if screen === "idle" || screen === "failed" || screen === "asking"}
    {#if setup && mixer}
      <Home
        {setups}
        currentId={current?.id ?? ""}
        onOpenSetup={(id) => void switchTo(id)}
        onAddSetup={addSetup}
        onRenameSetup={renameCurrent}
        onCopySetup={copySetup}
        onDeleteSetup={(id) => void removeSetup(id)}
        venueName={venue?.name ?? ""}
        {storageProblem}
        onVenues={() => go("profile")}
        mixerLine={mixerLineOf(mixer)}
        setupLine={current ? inputSummary(current.inputs, current.mainWord) : ""}
        {setupSaved}
        roomLine={roomStatus(room)}
        hasRoom={room !== null}
        asking={screen === "asking"}
        failure={screen === "failed" ? failure : ""}
        {lastNotes}
        roomLimit={roomNote}
        resumable={resumable !== null}
        batteryLow={environment.battery !== null && !environment.battery.charging && environment.battery.level <= 0.15}
        onSoundcheck={() => goTab("setup", "soundcheck")}
        onListen={() => void start()}
        onResume={() => void start(resumable)}
        onFinishLeftover={() => void finishLeftover()}
        onSetup={() => goTab("setup", "setup")}
      />
    {/if}
  {:else if report}
    <svelte:boundary onerror={screenFailed}>
      <Live
        {frame}
        offsetDb={calibration?.offsetDb ?? null}
        setup={setup ?? defaultInputs()}
        setupName={current?.name ?? "My church"}
        balance={current?.balance ?? null}
        {balanceAdvice}
        {balanceMethod}
        {builtIn}
        onBalanceLearned={(templates) => current && commit({ ...current, balance: templates })}
        onWrong={(entry) => void keepWrong(entry)}
        microphone={microphoneLine(report)}
        processingOff={report?.processingOff ?? null}
        {showNumbers}
        onShowNumbers={setShowNumbers}
        venue={current?.venue ?? "church"}
        mainWord={current?.mainWord ?? "Main"}
        mixer={mixer ?? defaultMixer(setup ?? defaultInputs())}
        {room}
        moment={momentState}
        instruments={instrumentState}
        {heardFrame}
        {shownFrame}
        {voiceLevel}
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
        onCalibrate={() => go("calibrate")}
        onEditSetup={() => goTab("setup", "setup")}
        onAlert={(event) => void alerts.raise(event)}
      />
      {#snippet failed(_error, reset)}
        <div class="page">
          <State kind="error" title="Starting the screen again">
            Something went wrong on this screen. Your service is kept and the listening has not stopped.
            {#snippet action()}<Button variant="primary" onclick={() => screenFailed(_error, reset)}>Carry on</Button>{/snippet}
          </State>
        </div>
      {/snippet}
    </svelte:boundary>
    <div class="page extras">
    {#if notice}<Banner tone="info">{notice}</Banner>{/if}

    <!-- Only a phone that is still processing the sound, or will not say, needs this card; "off" is one line in Show numbers. -->
    {#if report.processingOff !== true}
    <section class="panel card">
      <h2 class="t-card">Is the phone changing the sound?</h2>
      <p class:warn={report.processingOff === false}>{processingSentence(report)}</p>
      <dl>
        {#each STAGES as stage (stage.which)}<dt>{stage.label}</dt><dd>{stageText(report, stage.which)}</dd>{/each}
      </dl>
    </section>
    {/if}

    </div>

  {/if}

  {#if developerMode && view === "main"}
    <Recordings bind:this={recordings} {capture} />
    {#if screen === "idle"}
      <div class="page"><Button variant="secondary" onclick={() => go("label")}>Label recorded clips</Button></div>
    {/if}
  {/if}
</main>
</Shell>
{/if}

{#if intro}<Intro onDone={() => (intro = false)} />{/if}

<style>
  .boot { min-height: 100dvh; background: var(--base); }
  main { min-height: 100dvh; }
  p { margin: 0; }

  .card { padding: var(--s4); display: flex; flex-direction: column; gap: var(--s3); }
  h2 { margin: 0; }
  dl { margin: 0; display: grid; grid-template-columns: 1fr auto; gap: var(--s2) var(--s3); font-size: 15px; }
  dt { color: var(--dim); }
  dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
  .warn { color: var(--warn); font-weight: 600; }
  .extras { padding-top: 0; }
</style>
