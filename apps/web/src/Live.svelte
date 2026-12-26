<script lang="ts">
  import { createListeningQualityMeter, loudnessForMoment, withVenueEvidence, type AnalysisFrame, type ListeningQuality, type GuardIssue, type InstrumentState, type MomentState, type VoiceLevelReading } from "@eti/engine";
  import { emptyFrame, instrumentNode, pathTo, type InstrumentFrame, type Moment } from "@eti/ml";
  import type { RecognitionStatus } from "./lib/recognition";
  import { loudnessSentence, momentButtons, momentLabel } from "./lib/moments";
  import type { VenueType } from "./lib/venue";
  import { liveRows } from "./lib/rows";
  import type { InputsRecord } from "./lib/setup";
  import {
    confidenceWord,
    doseFraction,
    earsNote,
    earsWord,
    feedbackView,
    guardNote,
    listeningLabel,
    loudnessWord,
    roomLevel,
  } from "./lib/live";
  import { TOLERANCE_DB, toneView } from "./lib/tone";
  import { answerFor, feedbackWatchWord, bandLines, numbersHeading, readingsWait, rtaView, tilesFor, type Answer, type Tile } from "./lib/answer";
  import { createSteady, type Steady } from "./lib/steady-words";
  import { formatHz, readingGroups } from "./lib/readings";
  import { createMotionWindow, watchMotion } from "./lib/motion";
  import Readings from "./Readings.svelte";
  import Learn from "./Learn.svelte";
  import { clarityAdvice, createClarityTracker, type BalanceMethod, type BalanceReading, type BalanceTemplates, type ClarityReading } from "@eti/engine";
  import { createAdvisor } from "./lib/advisor";
  import { fixHeadline, fixViews } from "./lib/fixes";
  import { learnFromCard, learnFromNoKnob, learnFromRow, type LearnTopic } from "./lib/learn";
  import { profileFor, type MixerRecord } from "./lib/mixer-setup";
  import type { RoomRecord } from "./lib/room-store";
  import { advicePaused, liveNotices, splitNotices, type DecisionState, type ServiceLog, type WatchdogState } from "@eti/engine";
  import type { EnvironmentState } from "./lib/environment";
  import { Banner, Button, FeedbackPanel, Hearing, Icon, IconButton, LevelPanel, Listening, MoveDiagram, ProgressBar, RoomStrip, TonePanel, Toggle } from "./ui";
  import { channelLine, controlLine, moveKind, signedAmount } from "./lib/move";
  import Sheet from "./ui/Sheet.svelte";
  import { WRONG_REASONS, buildWrongEntry, type WrongEntry, type WrongReason } from "./lib/wrong-log";
  import { forFixResult, light as hapticDidIt, medium as hapticFeedback } from "./lib/haptics";
  import type { AlertEvent } from "./lib/alerts";
  import { liveAlerts, QUIET_LIVE, type LiveAlertState } from "./lib/live-alerts";
  import { onlySetupFamilies } from "./lib/setup-families";

  let {
    frame,
    offsetDb,
    setup,
    setupName,
    balance = null,
    balanceAdvice = false,
    balanceMethod = "fine",
    builtIn = null,
    onBalanceLearned,
    showNumbers,
    onShowNumbers,
    venue,
    mainWord,
    mixer,
    room,
    moment,
    instruments,
    heardFrame = null,
    shownFrame = null,
    voiceLevel = null,
    recognition,
    log,
    startDose,
    restartCount,
    watchdogState,
    environment,
    micPermission,
    onNoticeAction,
    onPickMoment,
    onAutoMoment,
    onStop,
    onCalibrate,
    onEditSetup,
    onWrong,
    microphone = null,
    processingOff = null,
    preview = null,
    onAlert,
  }: {
    frame: AnalysisFrame | null;
    offsetDb: number | null;
    setup: InputsRecord;
    /** The name of the setup that is listening, shown in the slim bar. */
    setupName: string;
    /** What the band sounds like in this room, from the line check. Null: the band tile says Not sure. */
    balance?: BalanceTemplates | null;
    balanceAdvice?: boolean;
    balanceMethod?: BalanceMethod;
    /** Balance with nothing taught, from the light splitter when its switch is on. */
    builtIn?: BalanceReading | null;
    onBalanceLearned?: (templates: BalanceTemplates) => void;
    /** One switch for the whole phone; numbers stay behind it. */
    showNumbers: boolean;
    onShowNumbers: (on: boolean) => void;
    /** What kind of place this is, which changes the words for the moments. */
    venue: VenueType;
    /** What this place calls the main speakers. */
    mainWord: string;
    mixer: MixerRecord;
    room: RoomRecord | null;
    moment: MomentState | null;
    instruments: InstrumentState[] | null;
    /** What the recogniser heard, through the instrument contract with fusion. When absent, Hearing reads the older readings. */
    heardFrame?: InstrumentFrame | null;
    /** The same frames held steady for the Hearing panel (packages/ml steady-hearing). Advice still reads heardFrame. */
    shownFrame?: InstrumentFrame | null;
    /** The level reader's latest reading of the singer against the band, or null without one. */
    voiceLevel?: VoiceLevelReading | null;
    recognition: RecognitionStatus | "off";
    /** The service so far. It lives in the app so this screen can be rebuilt without losing it. */
    log: ServiceLog | null;
    /** Hearing dose already used before this screen started, when a service is picked up again. */
    startDose: number;
    /** Goes up each time the engine is restarted; the advice starts fresh because the engine's clock does. */
    restartCount: number;
    watchdogState: WatchdogState;
    environment: EnvironmentState;
    micPermission: "granted" | "denied" | "unknown";
    onNoticeAction: (id: "allow-mic" | "retry" | "put-back-done") => void;
    onPickMoment: (m: Moment) => void;
    onAutoMoment: () => void;
    onStop: () => void;
    onCalibrate: () => void;
    /** Setup is not a tab once the venue is set up, so the service's own sheet is where it is changed. */
    onEditSetup?: () => void;
    /** The volunteer said a suggestion was wrong, and why. The app keeps it on the phone for learning. */
    onWrong?: (entry: WrongEntry) => void;
    /** The microphone path in words, for Show numbers: "48 kHz, one channel, phone processing off". */
    microphone?: string | null;
    /** Whether the phone's own sound processing is off, as the capture reports it. Null when not reported. */
    processingOff?: boolean | null;
    /**
     * Only for the contact sheets: a decision and program state the advisor would reach after minutes of
     * listening, so every Live state can be photographed from one frame. Null in the app.
     */
    preview?: { decision: DecisionState; programPresent: boolean; metrics?: Record<string, number | null> } | null;
    /** Feedback, listening stopping, a fix gone wrong, a new tip: the app decides how to get the volunteer's attention. */
    onAlert?: (event: AlertEvent) => void;
  } = $props();

  // Hearing dose builds up over the whole service, longer than the engine's one-hour
  // window, so it is summed here frame by frame.
  let dose = startDose;
  let lastTime = 0;
  let seenRestarts = restartCount;
  let shownDose = $state(startDose);

  // The advice runs on the phone from the same frames as the meters, so it works with no network.
  const advisor = createAdvisor(undefined, { onBalanceLearned: (templates) => onBalanceLearned?.(templates) });
  let decision = $state.raw<DecisionState>(advisor.state());
  // Whether there is a service to judge. False means every verdict waits and the readings are the room's own noise.
  let programPresent = $state(false);
  // The frame as the engine judges it: thumps with no voice are the phone being handled, which the signal alone does not show.
  let extraIssues = $state.raw<GuardIssue[]>([]);
  let learning = $state.raw<LearnTopic | null>(null);
  const clarityTracker = createClarityTracker(advisor.floor);
  // The silence the soundcheck heard stands in for the quiet a service that starts loud never shows.
  $effect(() => advisor.floor.seed(room?.silenceDbfs ?? null));
  let clarity = $state.raw<ClarityReading | null>(null);
  // Listening quality is worked out from what the microphone hears and how the phone is held. It is shown,
  // never used to gate advice, so a wrong cause can only mislabel the figure, not change what Etí says.
  const qualityMeter = createListeningQualityMeter();
  const motion = createMotionWindow();
  let quality = $state.raw<ListeningQuality | null>(null);
  $effect(() => watchMotion(typeof window === "undefined" ? null : window, motion, () => performance.now() / 1000));

  $effect(() => {
    if (!frame) return;
    if (restartCount !== seenRestarts) {
      // The engine's clock started again at zero, so the advice and the time step start fresh.
      seenRestarts = restartCount;
      advisor.reset();
      qualityMeter.reset();
      lastTime = 0;
    }
    const dt = frame.timeSeconds - lastTime;
    lastTime = frame.timeSeconds;
    const spl = roomLevel(frame, offsetDb).splA;
    if (spl !== null && dt > 0 && dt < 2) {
      dose += doseFraction(spl, dt);
      shownDose = dose;
    }
    // The advisor goes first: its gate feeds the ambient floor that the words measure reads.
    decision = advisor.update({ frame, moment, instruments, heard: heardFrame?.heard ?? null, offsetDb, doseFraction: dose, room, mixer, mainWord, balance, balanceAdvice, balanceMethod, voiceLevel, builtIn });
    programPresent = advisor.program().programPresent;
    if (preview) {
      decision = preview.decision;
      programPresent = preview.programPresent;
    }
    extraIssues = advisor.extraGuardIssues();
    quality = qualityMeter.update({ frame, programPresent, motion: motion.spread(), processingOn: processingOff === null ? null : !processingOff });
    // The words tile reads the speech level and the pauses between phrases while someone is speaking.
    clarity = clarityTracker.update({
      timeSeconds: frame.timeSeconds,
      leqFramesDbfs: frame.leqFramesDbfs,
      bandCentres: frame.speechBands.centres,
      bandLevelsDb: frame.speechBands.levelsDb,
      speaking: moment?.moment === "speaking" && !frame.guard.issues.includes("silent"),
      excluded: frame.guard.issues.includes("clipping") || frame.guard.issues.includes("handling"),
      room: room?.summary ?? null,
      bandPlaying: (instruments ?? []).some((i) => i.present === true && i.id !== "speech" && i.id !== "singing"),
    });
    log?.push({
      t: frame.timeSeconds,
      splA: spl,
      moment: moment?.moment ?? null,
      ringing: frame.feedback.status === "ringing",
      ringHz: frame.feedback.tones[0]?.frequency ?? null,
      dose,
      activeProblems: decision.cards.filter((c) => c.state === "todo").map((c) => c.problemId),
    });
    log?.syncFixes(decision.log);
  });

  const notices = $derived(
    liveNotices({
      micPermission,
      watchdog: watchdogState,
      visible: environment.visible,
      online: environment.online,
      guardIssues: frame?.guard.issues ?? [],
      guardConfidence: frame?.guard.confidence ?? 1,
      moment: moment?.moment ?? null,
      momentConfirmed: moment?.status === "confirmed" || moment?.status === "manual",
      coolingDown: decision.status === "cooling",
      worseUndo: decision.cards.find((c) => c.state === "worse")?.undo?.instruction ?? null,
      battery: environment.battery,
      hot: environment.hot,
    }),
  );
  const split = $derived(splitNotices(notices));
  const paused = $derived(advicePaused(notices));
  const saving = $derived(notices.some((n) => n.id === "saving-battery"));
  function onNotice(id: "allow-mic" | "retry" | "put-back-done"): void {
    if (id === "put-back-done") undone();
    else onNoticeAction(id);
  }

  const fixes = $derived(fixViews(decision));
  const fixNote = $derived(fixHeadline(decision));
  const profile = $derived(profileFor(mixer));
  const now = (): number => frame?.timeSeconds ?? 0;
  const didIt = (): void => {
    hapticDidIt();
    decision = advisor.didIt(now());
  };
  const undone = (): void => void (decision = advisor.undone(now()));

  // "That's wrong": the card the volunteer disagreed with, while the reasons sheet is open.
  let wrongCard = $state.raw<{ problemId: string; advice: string } | null>(null);
  let wrongThanks = $state(false);
  const wrongPicked = (reason: WrongReason): void => {
    const card = wrongCard;
    wrongCard = null;
    if (!card) return;
    onWrong?.(buildWrongEntry({ nowMs: Date.now(), serviceSeconds: now(), problemId: card.problemId, advice: card.advice, reason, moment: moment?.moment ?? null, profileId: mixer.profileId ?? null }));
    // A wrong suggestion goes quiet for a while, the same as one the volunteer will not do.
    decision = advisor.skip(card.problemId, now());
    wrongThanks = true;
    // The thank-you is a passing line, not a new state of the screen.
    setTimeout(() => (wrongThanks = false), 8000);
  };

  const level = $derived(frame ? roomLevel(frame, offsetDb).splA : null);
  // Until recognition has a moment, the plain hearing-safety words apply; after that the words are about the moment.
  const word = $derived.by(() => {
    if (level === null) return null;
    if (moment?.moment) return loudnessSentence(loudnessForMoment(moment.moment, level), moment.moment, venue);
    return loudnessWord(level);
  });
  const levelVerdict = $derived(level === null ? null : loudnessForMoment(moment?.moment ?? null, level));
  const feedback = $derived(frame ? feedbackView(frame.feedback) : null);
  const note = $derived(frame ? guardNote(frame.guard) : null);
  // The word and the figure in Show numbers come from the same place, so they never disagree.
  const confidence = $derived(frame ? confidenceWord(Math.min(frame.guard.confidence, quality?.score ?? 1)) : null);

  const tone = $derived(frame ? toneView(frame.bands.centres, frame.bands.levelsDb, moment?.moment ?? null) : null);
  // Without the recogniser's own frame, the tracked entries stand in: the deepest playing entry of each chain, as the frame would name it.
  const heardAll = $derived.by((): InstrumentFrame | null => {
    // The line check's taught inputs can settle a family the recogniser left as not sure, at this venue only.
    const shown = shownFrame ?? heardFrame;
    if (shown) return balance ? withVenueEvidence(shown, advisor.balanceReading()) : shown;
    if (!instruments) return null;
    if (instruments.every((i) => i.present === null)) return emptyFrame(frame?.timeSeconds ?? 0, true);
    const on = instruments.filter((i) => i.present === true && instrumentNode(i.id));
    const deepest = on.filter((i) => !on.some((o) => o.id !== i.id && pathTo(o.id).some((n) => n.id === i.id)));
    const playing = deepest.map((i) => ({ id: i.id, depth: instrumentNode(i.id)!.depth, confidence: i.score, levelDb: null, calibrated: false }));
    playing.sort((a, b) => b.confidence - a.confidence);
    return { ...emptyFrame(frame?.timeSeconds ?? 0, false), playing };
  });
  // The panel names only families the Setup lists; advice still reads the whole frame.
  const heard = $derived(heardAll ? onlySetupFamilies(heardAll, setup) : null);
  const groups = $derived(liveRows({ setup, instruments, frame, programPresent, moment: moment?.moment ?? null }));
  const momentNote = $derived(
    moment === null || moment.moment === null
      ? recognition === "failed" ? "Not available right now" : "Listening for it"
      : moment.status === "manual" ? "Set by you" : moment.status === "guess" ? "Picked up automatically, checking" : "Picked up automatically",
  );

  const judged = $derived(frame && extraIssues.length > 0 ? { ...frame, guard: { ...frame.guard, issues: [...frame.guard.issues, ...extraIssues.filter((i) => !frame.guard.issues.includes(i))], confidence: Math.min(frame.guard.confidence, 0.2) } } : frame);
  // The screen's words hold steady: a new answer, tile verdict or level sentence shows once it has held for
  // a few seconds. Feedback and a fix the decision layer has already waited for show at once.
  const ANSWER_HOLD_SECONDS = 4;
  const TILE_HOLD_SECONDS = 5;
  const steadyAnswer = createSteady<Answer>({ key: (a) => `${a.kind}|${a.text}`, holdSeconds: ANSWER_HOLD_SECONDS, urgent: (a) => a.kind === "feedback" || a.kind === "fix" || (a.kind === "result" && a.act) });
  const steadyTiles = new Map<Tile["id"], Steady<Tile>>();
  const steadyTile = (t: Tile): Tile => {
    let s = steadyTiles.get(t.id);
    if (!s) steadyTiles.set(t.id, (s = createSteady<Tile>({ key: (x) => `${x.state}|${x.word}`, holdSeconds: TILE_HOLD_SECONDS })));
    return s.update(now(), t);
  };
  const steadyWord = createSteady<string | null>({ key: (w) => w ?? "", holdSeconds: TILE_HOLD_SECONDS });
  const steadyConfidence = createSteady<string | null>({ key: (w) => w ?? "", holdSeconds: TILE_HOLD_SECONDS });
  const shownWord = $derived(steadyWord.update(now(), word));
  const shownConfidence = $derived(steadyConfidence.update(now(), confidence));
  const steadyNote = createSteady<string | null>({ key: (w) => w ?? "", holdSeconds: TILE_HOLD_SECONDS });
  const shownNote = $derived(steadyNote.update(now(), note));
  const answer = $derived(steadyAnswer.update(now(), answerFor({ frame: judged, decision, level, moment: moment?.moment ?? null, programPresent })));
  const tiles = $derived(tilesFor({ programPresent, frame, decision, level, moment: moment?.moment ?? null, boom: tone?.zones[0] ?? null, toleranceDb: TOLERANCE_DB, balance: { taught: balance !== null, reading: advisor.balanceReading() }, clarity: { hasRoom: room?.summary != null, reading: clarity } }).map(steadyTile));
  const waiting = $derived(readingsWait(frame, decision));
  const front = $derived(fixes.find((f) => f.kind === "active") ?? fixes[0] ?? null);
  const waitingCount = $derived(fixes.filter((f) => f.kind === "waiting").length);
  const watch = $derived(feedbackWatchWord(frame?.feedback ?? null));
  const rta = $derived(frame ? rtaView(frame.bands.centres, frame.bands.levelsDb) : null);
  // The advisor keeps the values its last decision read; a new decision is the moment they change.
  const metricsNow = $derived.by(() => {
    void decision;
    return preview?.metrics ?? advisor.metrics();
  });
  // How the moment was picked, with the tracker's own share when it picked it, so an engineer can see how firm it is.
  const momentHow = $derived(
    !moment?.moment
      ? ""
      : moment.status === "manual"
        ? "Set by you"
        : `Picked up automatically, ${Math.round((moment.shares[moment.moment] ?? 0) * 100)}% of recent listening${moment.status === "guess" ? ", still checking" : ""}`,
  );
  // Show numbers and the evidence sheet read the same groups, so the two never disagree.
  const readings = $derived(
    frame
      ? readingGroups({
          frame,
          offsetDb,
          card: answer.card ?? front?.card ?? null,
          metrics: metricsNow,
          zones: tone?.zones ?? null,
          toleranceDb: TOLERANCE_DB,
          clarity: moment?.moment === "speaking" ? clarity : null,
          programPresent,
          moment: moment?.moment ? { label: momentLabel(moment.moment, venue), how: momentHow } : null,
          microphone,
          quality,
        })
      : [],
  );
  const bandRows = $derived(frame ? bandLines(frame.bands.centres, frame.bands.levelsDb) : []);
  let sheetOpen = $state(false);
  let openTile = $state<Tile["id"] | null>(null);
  let noKnobOpen = $state(false);

  // The moment something changes that needs the volunteer (feedback, listening stopping, a fix gone
  // wrong, a new tip), not on every frame it stays that way. The app picks the buzz or the notice.
  let alertBefore: LiveAlertState = QUIET_LIVE;
  $effect(() => {
    const now: LiveAlertState = {
      feedback: answer.kind === "feedback",
      ringHz: frame?.feedback.tones[0]?.frequency ?? null,
      notice: primaryNotice?.id ?? null,
      worse: decision.cards.some((c) => c.state === "worse"),
      topTip: decision.cards.find((c) => c.state === "todo")?.problemId ?? null,
    };
    for (const event of liveAlerts(alertBefore, now)) {
      if (onAlert) onAlert(event);
      else if (event.kind === "feedback") hapticFeedback();
    }
    alertBefore = now;
  });

  // The engine's verdict on a fix, felt once when it lands: success if it helped, a warning if not.
  let seenResults = 0;
  $effect(() => {
    const results = decision.log.filter((e) => e.kind === "result");
    if (results.length > seenResults) forFixResult(results[results.length - 1]?.result);
    seenResults = results.length;
  });

  // RTA drawing: 350 by 110, 30 dB either side of the middle, frequency on a log axis from 50 Hz to 20 kHz.
  const xFor = (hz: number): number => 5 + (Math.log(hz / 50) / Math.log(20000 / 50)) * 340;
  const yFor = (db: number): number => 55 - Math.max(-27, Math.min(27, db)) * 2;
  const line = (points: Array<{ hz: number; v: number }>): string => points.map((p, i) => `${i === 0 ? "M" : "L"}${xFor(p.hz).toFixed(1)} ${yFor(p.v).toFixed(1)}`).join(" ");
  const tileRows = (id: Tile["id"]): string[] => {
    const wanted = id === "voice" ? ["Voices"] : id === "band" ? ["Band"] : id === "low" ? ["Low end"] : [];
    return groups.filter((g) => wanted.includes(g.title)).flatMap((g) => g.rows.map((r) => `${r.name}: ${r.state}`));
  };
  // The room's real spectrum drives the living indicator; with no frame yet it breathes on its own.
  const bars = $derived(frame ? frame.bands.levelsDb.map((db) => Math.min(1, Math.max(0, (db + 80) / 50))) : null);
  const momentWordNow = $derived(moment?.moment ? momentLabel(moment.moment, venue) : "Moment not set");
  const alarm = $derived(answer.kind === "feedback");
  // While the room rings, only the ringing matters; the rest would bury the one number that helps.
  const shownReadings = $derived(alarm ? readings.filter((g) => g.id === "feedback") : readings);
  // The answer already says "Try not to knock the phone"; the notice about the knock above it would only repeat it.
  // The ring that set the alarm off, for the big reading on the red screen: its pitch and how fast it grows.
  const ring = $derived(alarm && frame ? (frame.feedback.tones[0] ?? null) : null);
  const move = $derived(answer.card && (answer.kind === "fix" || alarm) ? moveKind(answer.card.advice.fix) : null);
  const moveChannel = $derived(answer.card ? channelLine(answer.card.advice.channel) : null);
  // The move row already prints the signed amount beside the drawing; a second "Amount" line under it
  // with Show numbers on said the same thing twice.
  const moveShown = $derived((answer.kind === "fix" || alarm) && !!answer.card && (move !== null || moveChannel !== null));
  const amountInMove = $derived(moveShown && !!answer.card && signedAmount(answer.card.advice.fix, answer.card.advice.amountDb) !== null);
  const amountLine = $derived(showNumbers && !amountInMove ? (answer.card?.advice.numbers ?? null) : null);
  const primaryNotice = $derived(split.primary && !(split.primary.id === "hold-still" && answer.kind === "hold") ? split.primary : null);
  // When Etí cannot hear at all, the notice is the whole answer. "Waiting for the music." under "Can't hear
  // the room" told the volunteer two different things at once.
  const deaf = $derived(primaryNotice !== null && (primaryNotice.id === "mic-off" || primaryNotice.id === "silent" || primaryNotice.id === "restart-failed"));
  const holdNote = $derived(answer.kind === "hold" ? (notices.find((n) => n.id === "hold-still")?.body ?? null) : null);
  // Loud for how long, in plain words. Without calibration the phone cannot say; the How loud tile already
  // says to calibrate, so this line is left out rather than repeating it.
  const exposure = $derived(offsetDb === null ? null : `${earsWord(shownDose)}, ${earsNote(shownDose).toLowerCase()}`);
  // The panels carry loudness (the level meter) and the low end (the tone graph); the tiles keep the rest.
  const boardTiles = $derived(tiles.filter((t) => t.id !== "loud" && t.id !== "low"));
  // The level panel's word: with music, whether it is right for the moment; without, how loud the room is.
  const levelWord = $derived.by(() => {
    if (level === null) return null;
    if (!programPresent) return loudnessWord(level);
    const t = tiles.find((x) => x.id === "loud");
    return t && (t.state === "right" || t.state === "off") ? t.word : null;
  });
  let evidenceOpen = $state(false);
</script>

{#if learning}
  <Learn topic={learning} onBack={() => (learning = null)} />
{:else}
<section class="page live" class:saving class:alarm>
  {#if alarm}<div class="hazard" aria-hidden="true"></div>{/if}
  <header class="head">
    <div class="who">
      <h1 class="setupname">{setupName}</h1>
      <Listening {bars} count={6} active={micPermission !== "denied"} word={micPermission === "denied" ? "Mic off" : alarm ? "Watching" : frame ? listeningLabel(frame.timeSeconds) : "Starting"} />
    </div>
    <div class="headright">
      <button type="button" class="momentchip" aria-haspopup="dialog" aria-expanded={sheetOpen} onclick={() => (sheetOpen = !sheetOpen)}>
        {momentWordNow}<Icon name="caret" size={18} /><span class="sr-only">. Change what is happening now, or end the service</span>
      </button>
      <!-- Setup is off the tab bar once done, so it stays one tap away in the corner, where a
           volunteer who set something up wrong will look. Hidden during an alarm, which owns the screen. -->
      {#if onEditSetup && !alarm}<IconButton icon="setup" label="Setup: change it or start over" onclick={() => onEditSetup?.()} />{/if}
    </div>
  </header>

  <Sheet open={sheetOpen} label="What is happening now" onclose={() => (sheetOpen = false)}>
    <div class="moment-grid" role="group" aria-label="Moment in the service">
      {#each momentButtons(venue) as b (b.id)}
        <button type="button" class="moment" aria-pressed={moment?.moment === b.id} onclick={() => { onPickMoment(b.id); sheetOpen = false; }}>{b.label}</button>
      {/each}
    </div>
    <p class="t-small dim">{momentNote}</p>
    {#if moment?.status === "manual"}
      <Button variant="quiet" onclick={() => { onAutoMoment(); sheetOpen = false; }}>
        Go back to automatic{moment.automatic ? ` (Etí hears ${momentLabel(moment.automatic, venue).toLowerCase()})` : ""}
      </Button>
    {/if}
    {#if onEditSetup}<Button variant="quiet" onclick={() => { sheetOpen = false; onEditSetup?.(); }}>Change the setup</Button>{/if}
    <Button variant="danger" onclick={() => { sheetOpen = false; onStop(); }}>End service</Button>
  </Sheet>

  {#if primaryNotice && !alarm}
    {@const n = primaryNotice}
    <section class="notice" class:urgent={n.urgent} aria-live="polite">
      <p class="t-label dim">{n.when}</p>
      <p class="notice-title t-card">{n.title}</p>
      <p class="t-small dim">{n.body}</p>
      {#if n.action}
        <Button onclick={() => onNotice(n.action!.id)}>{n.action.label}</Button>
      {/if}
    </section>
  {/if}

  <!-- The room's level sits at the top like a console's master meter: always there, always moving, with
       the hearing-safety lines on it. Hidden while the room rings (only the fix matters) or Etí cannot hear. -->
  {#if !alarm && !deaf}
    <LevelPanel splA={level} aDbfs={frame?.level.aSlowDbfs ?? null} verdict={levelWord} {exposure} expanded={openTile === "loud"} onpress={() => (level === null ? onCalibrate() : (openTile = openTile === "loud" ? null : "loud"))} />
  {/if}

  <!-- The answer is the first thing and the biggest: whether things are fine, and if not, the one thing to do.
       A fix is an amber cue card; feedback turns the whole screen red. -->
  {#if !deaf || alarm}
  <section class="answer {answer.kind}" class:act={answer.act} class:cue={answer.kind === "fix"} aria-live={alarm ? "assertive" : "polite"}>
    {#if answer.kind === "fix"}
      <p class="cue-head"><span>Do this now</span>{#if waitingCount > 0}<span class="num">1 of {waitingCount + 1}</span>{/if}</p>
    {:else if alarm}
      <p class="tag danger"><span class="octagon" aria-hidden="true"><Icon name="alert" size={22} /></span><span class="alarm-word">Feedback{#if answer.note}<span class="tagnote t-small">{answer.note}</span>{/if}</span></p>
      {#if ring}
        <p class="ringhz mono">{formatHz(ring.frequency)}</p>
        <p class="ringnote">{ring.state === "ringing" ? "Ringing" : "Building"}{ring.growthDbPerSecond > 0.5 ? `, +${Math.round(ring.growthDbPerSecond)} dB a second` : ""}</p>
      {/if}
    {:else if answer.kind === "good"}
      <span class="okmark"><Icon name="check" size={28} label="All good" /></span>
    {:else if answer.kind === "result"}
      <span class="okmark" class:no={front?.tone !== "good"}>{#if front?.tone === "good"}<Icon name="check" size={28} label="Better" />{:else}<Icon name="alert" size={28} label="Not better" />{/if}</span>
    {:else if answer.kind === "checking" && front}
      <p class="t-label tag checking"><span class="dot" aria-hidden="true"></span>Checking</p>
    {/if}
    <!-- Under the red Feedback tag the instruction's own leading "Feedback." would say the word twice in a row. -->
    <p class="answer-text" role="heading" aria-level="1">{alarm ? answer.text.replace(/^Feedback\.\s+/, "") : answer.text}</p>
    {#if answer.kind === "checking" && front?.card.windowSeconds}
      <ProgressBar windowMs={front.card.windowSeconds * 1000} />
    {/if}
    {#if (answer.kind === "fix" || alarm) && answer.card && (move || moveChannel)}
      {@const advice = answer.card.advice}
      {@const amount = signedAmount(advice.fix, advice.amountDb)}
      <div class="move-row">
        {#if move}<MoveDiagram kind={move} size={alarm ? 80 : 72} />{/if}
        <!-- The channel and the amount share the first line, so the card stays short enough for the meters
             below it to fit on one phone screen. -->
        <div class="move-words">
          <span class="chline">
            {#if moveChannel}<span class="ch">{moveChannel}</span>{:else if advice.channel}<span class="ch">{advice.channel.name}</span>{/if}
            {#if amount}<span class="amount mono">{amount}</span>{/if}
          </span>
          {#if answer.where}<span class="where">{#if moveChannel && advice.channel}<span class="chname">{advice.channel.name}.</span>{" "}{/if}{controlLine(answer.where, advice.channel)}</span>
          {:else if moveChannel && advice.channel}<span class="where"><span class="chname">{advice.channel.name}</span></span>{/if}
        </div>
      </div>
    {/if}
    {#if (answer.where && !moveShown) || amountLine}
      <dl class="spec">
        {#if answer.where && !moveShown}<dt class="t-label">Where</dt><dd class="t-body where">{answer.where}</dd>{/if}
        {#if amountLine}<dt class="t-label">Amount</dt><dd class="t-small engineer mono">{amountLine}</dd>{/if}
      </dl>
    {/if}
    {#if waiting}<p class="t-small wait-note">{waiting.note}</p>{/if}
  </section>
  {/if}
  <!-- "That's wrong" sits beside the reason it disputes, which frees a whole row of buttons for the meters. -->
  {#if answer.card && answer.canDoIt && !alarm}
    {@const disputed = answer.card}
    <div class="whyrow">
      <p class="why">{disputed.advice.reason}</p>
      <Button variant="quiet" size="sm" onclick={() => { wrongThanks = false; wrongCard = { problemId: disputed.problemId, advice: disputed.advice.instruction }; }}>That's wrong</Button>
    </div>
  {/if}
  {#if holdNote}<p class="t-small dim">{holdNote}</p>{/if}
  {#if answer.note && !alarm}
    <p class="t-small dim listening">{answer.note}</p>
  {/if}
  {#if answer.canDoIt && answer.card}
    {@const shown = answer.card}
    <div class="buttons" class:alarmbuttons={alarm}>
      {#if alarm}
        <button type="button" class="stop" onclick={didIt}>I turned it down</button>
      {:else}
        <div class="pair">
          <Button variant="primary" size="lg" onclick={didIt}>I did it</Button>
          <Button size="lg" onclick={() => (learning = learnFromCard(shown, profile))}>Show me where</Button>
        </div>
      {/if}
    </div>
    {#if alarm && ring}<p class="after">Then cut {formatHz(ring.frequency)} on the graphic EQ, if you have one.</p>{/if}
  {/if}
  {#if wrongThanks && !(answer.canDoIt && answer.card)}<p class="t-small dim" aria-live="polite">Noted. Etí leaves that one for now.</p>{/if}
  {#if front?.canUndo}
    <div class="buttons"><Button variant="primary" onclick={undone}>I put it back</Button></div>
  {/if}
  {#if fixNote && answer.kind === "good"}<p class="t-small dim">{fixNote}</p>{/if}
  {#if !alarm && !deaf}
    {#if split.notes.filter((n) => n.id !== "offline").length > 0}
      <p class="t-small dim notes">{split.notes.filter((n) => n.id !== "offline").map((n) => n.title).join(" · ")}</p>
    {/if}
    <!-- The board: the feedback watch and what Etí hears side by side, then the tone. Each is a small
         instrument that reads at a glance, so a phone screen holds the answer and every live reading. -->
    <div class="board">
      <FeedbackPanel status={frame?.feedback.status === "ringing" ? "ringing" : frame?.feedback.status === "watching" ? "watching" : "clear"} hz={frame?.feedback.status !== "clear" ? (frame?.feedback.tones[0]?.frequency ?? null) : null} />
      <Hearing frame={heard} compact limit={5} />
    </div>
    {#if programPresent}
      <TonePanel zones={tone?.zones ?? null} expanded={openTile === "low"} onpress={() => (openTile = openTile === "low" ? null : "low")} />
    {/if}
    {#if openTile === "loud" || (openTile && programPresent)}
      <section class="detail" aria-live="polite">
        {#if openTile === "loud"}
          <p class="t-body">{shownWord ?? "Waiting for sound."}</p>
          {#if level !== null}<p class="t-small dim engineer num">{Math.round(level)} dB(A) now</p>{/if}
        {:else if openTile === "words"}
          {#if clarity && clarity.word !== "Clear"}<p class="t-body">{clarityAdvice(clarity.cause, mainWord)}</p>{:else if clarity}<p class="t-body">People in the seats should follow the words.</p>{:else}<p class="t-body dim">Etí listens for a few phrases first.</p>{/if}
          {#if showNumbers && tiles.find((x) => x.id === "words")?.engineer}<p class="t-small dim engineer num">{tiles.find((x) => x.id === "words")?.engineer}</p>{/if}
        {:else}
          {#each tileRows(openTile) as r (r)}<p class="t-body">{r}</p>{:else}<p class="t-body dim">Nothing counted for this in Setup.</p>{/each}
          {#if openTile === "low" && tone}<p class="t-small dim engineer num">Low zone {tone.zones[0]!.deviationDb >= 0 ? "+" : ""}{tone.zones[0]!.deviationDb.toFixed(1)} dB from the target</p>{/if}
        {/if}
      </section>
    {/if}

    {#if programPresent && boardTiles.length > 0}
      <section class="tiles" class:wait={waiting !== null} aria-label="How it sounds">
        {#each boardTiles as tile (tile.id)}
          <button type="button" class="tile" class:off={tile.state === "off"} aria-expanded={openTile === tile.id} onclick={() => (openTile = openTile === tile.id ? null : tile.id)}>
            <RoomStrip label={tile.name} word={tile.word} at={tile.bar ? tile.bar.level : null} off={tile.state === "off"} zoneLeft={tile.bar?.zoneLeft ?? 34} zoneWidth={tile.bar?.zoneWidth ?? 32} />
          </button>
        {/each}
      </section>
    {/if}
    {#if decision.noKnob.length > 0}
      <button type="button" class="no-knob-toggle t-small dim" aria-expanded={noKnobOpen} onclick={() => (noKnobOpen = !noKnobOpen)}>
        {decision.noKnob.length === 1 ? "One thing with no control to fix it" : `${decision.noKnob.length} things with no control to fix them`}
      </button>
      {#if noKnobOpen}
        <section class="detail" aria-live="polite">
          {#each decision.noKnob as item (item.problemId)}
            <button type="button" class="no-knob t-small dim" onclick={() => (learning = learnFromNoKnob(item))}>{item.title}. {item.note}.</button>
          {/each}
        </section>
      {/if}
    {/if}
  {/if}

  {#if showNumbers && shownReadings.length > 0}
    <Readings groups={shownReadings} label={numbersHeading(programPresent)} />
  {/if}

  {#if !alarm}
    <footer class="foot">
      <button type="button" class="evidence t-small" aria-haspopup="dialog" onclick={() => (evidenceOpen = true)}>Why Etí says this</button>
      <Toggle label="Show numbers" checked={showNumbers} onchange={onShowNumbers} />
    </footer>
  {/if}
</section>

<Sheet open={wrongCard !== null} label="What is wrong with it" onclose={() => (wrongCard = null)}>
  <h2 class="t-card">What is wrong with it?</h2>
  <p class="t-small dim">{wrongCard?.advice}</p>
  <div class="buttons" role="group" aria-label="Reasons">
    {#each WRONG_REASONS as r (r.id)}<Button onclick={() => wrongPicked(r.id)}>{r.label}</Button>{/each}
  </div>
  <p class="t-small dim">Kept on this phone with Etí's words and the moment, never the sound. You can share or delete it in About.</p>
</Sheet>

<Sheet open={evidenceOpen} label="Why Etí says this" onclose={() => (evidenceOpen = false)}>
  <section class="numbers" aria-label="Numbers">
    <h2 class="t-card">{numbersHeading(programPresent)}</h2>
    <p class="t-small dim">{shownNote ?? (shownConfidence ? `Etí's confidence is ${shownConfidence.toLowerCase()}.` : "Etí has not heard enough yet.")}</p>
    <Readings groups={readings} label={numbersHeading(programPresent)} />
    {#if rta}
      <svg width="100%" viewBox="0 0 350 110" role="img" aria-label="Third-octave curve against the target">
        {#if programPresent}<path d={line(rta.filter((p) => !Number.isNaN(p.targetDb)).map((p) => ({ hz: p.hz, v: p.targetDb })))} fill="none" stroke="var(--faint)" stroke-width="1.5" stroke-dasharray="5 5" />{/if}
        <path d={line(rta.map((p) => ({ hz: p.hz, v: p.levelDb })))} fill="none" stroke="var(--text)" stroke-width="2" />
      </svg>
      <p class="t-small dim">{programPresent ? "Line is the room, dashes are the target. 50 Hz to 20 kHz." : "Room noise: nothing is playing, so there is no target. 50 Hz to 20 kHz."}</p>
    {/if}
    <h3 class="t-label dim">Every third-octave band</h3>
    <p class="t-small dim">As the mic hears them: unweighted, slow meter, against the phone's full scale. Nothing is boosted to make up for the phone. Below 100 Hz a phone mic is only approximate.</p>
    <dl class="nums">
      {#each bandRows as row (row.hz)}<dt>{formatHz(row.hz)}</dt><dd class="num">{row.value}</dd>{/each}
    </dl>
  </section>
</Sheet>
{/if}

<style>
  /* A dashboard, not a document: the panels sit 12 px apart so the answer and every live reading fit
     on one phone screen, with the rest below. */
  .live {
    padding-top: var(--s2);
    position: relative;
    /* 10 px between sections: at 360 x 740 this is what lets the fix card, its buttons and the
       feedback and hearing panels all sit above the tab bar. */
    gap: 10px;
  }
  /* Saving battery stops motion (see kit.css data-hidden rules); it never greys the screen out. */
  .live.saving :global(.b) {
    animation: none;
  }
  /* Feedback takes the whole screen: the page itself turns red, so it reads from across the room before
     a single word is read, and only the fix remains on it. */
  .live.alarm {
    background: var(--danger);
    color: var(--onDanger);
    min-height: 100dvh;
    --dim: color-mix(in srgb, var(--onDanger) 78%, var(--danger));
    --line: color-mix(in srgb, var(--onDanger) 28%, var(--danger));
  }
  /* Green bars vanish on red; on the alarm page the sign of life takes the page's own ink. */
  .live.alarm .who :global(.li .b) {
    background: var(--onDanger);
  }
  .live.alarm .momentchip {
    background: transparent;
    border-color: color-mix(in srgb, var(--onDanger) 45%, transparent);
    color: var(--onDanger);
  }
  /* The page edge carries a hatched band, so the alarm reads by pattern too, not by colour alone. */
  .hazard {
    height: 10px;
    margin: calc(var(--s2) * -1) calc(var(--margin) * -1) 0;
    background: repeating-linear-gradient(135deg, var(--onDanger) 0 10px, transparent 10px 20px);
    opacity: 0.85;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s3);
    min-height: 56px;
  }
  .who {
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
  }
  /* Under the setup name the listening bars are a small, quiet sign of life, not a meter to read. */
  .who :global(.li) {
    min-height: 24px;
    gap: var(--s2);
  }
  .who :global(.li .bars) {
    flex: none;
    width: 26px;
    gap: 2px;
  }
  .who :global(.li .bars),
  .who :global(.li .b) {
    height: 14px;
  }
  .who :global(.li .word) {
    font-size: 13px;
  }
  .headright {
    flex: none;
    display: flex;
    align-items: center;
    gap: var(--s1);
    margin-right: calc(var(--s2) * -1);
  }
  .setupname {
    font-size: 17px;
    line-height: 22px;
    font-weight: 600;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
  }
  /* The moment is a pill on the right: what Etí thinks is happening, and the way to correct it. */
  .momentchip {
    flex: none;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0 var(--s3) 0 var(--s4);
    border-radius: var(--r-pill);
    border: 1px solid var(--line);
    background: var(--raised);
    color: var(--text);
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
  }
  .moment-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--s2);
  }
  .moment {
    min-height: 52px;
    border-radius: var(--r-pill);
    border: 1.5px solid color-mix(in srgb, var(--text) 24%, transparent);
    background: transparent;
    color: var(--text);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  .moment[aria-pressed="true"] {
    background: var(--text);
    border-color: var(--text);
    color: var(--base);
  }
  .notice {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--lift);
    padding: var(--pad);
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
  .notice.urgent {
    background: var(--warnSoft);
    border-color: transparent;
  }
  .notice.urgent .t-label {
    color: var(--warn);
  }
  .notice-title {
    margin: 0;
  }

  /* The answer is the one panel that matters. A fix to make is the cue card: the only amber fill on the
     screen and the biggest words, so a volunteer finds it at arm's length in a dim room. Other answers
     (all good, checking, unsure) sit on a quiet surface; amber means only "act on this". */
  .answer {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 20px;
    padding: 16px 18px 18px;
  }
  .answer.cue {
    background: var(--act);
    color: var(--onAct);
    border-color: transparent;
    padding: 14px 18px 16px;
    gap: 10px;
    --dim: color-mix(in srgb, var(--onAct) 72%, var(--act));
    --line: color-mix(in srgb, var(--onAct) 22%, var(--act));
  }
  .answer.feedback {
    background: transparent;
    border-color: transparent;
    padding: var(--s2) 0 0;
  }
  .cue-head {
    margin: 0;
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    font-size: 13px;
    line-height: 16px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .cue-head .num {
    font-family: var(--mono);
    font-weight: 500;
    letter-spacing: 0;
    text-transform: none;
  }
  .answer-text {
    margin: 0;
    font-size: 30px;
    line-height: 34px;
    font-weight: 700;
    letter-spacing: -0.03em;
    text-wrap: balance;
  }
  .answer.cue .answer-text {
    font-size: 30px;
    line-height: 33px;
    font-weight: 750;
  }
  .answer.good .answer-text,
  .answer.waiting .answer-text,
  .answer.cooling .answer-text,
  .answer.unsure .answer-text,
  .answer.hold .answer-text {
    font-size: 26px;
    line-height: 31px;
  }
  .answer.feedback .answer-text {
    font-size: 36px;
    line-height: 39px;
    font-weight: 750;
  }
  .tag {
    margin: 0;
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    color: var(--dim);
    font-weight: 600;
  }
  .tag .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: currentColor;
  }
  .tag.danger {
    color: var(--onDanger);
  }
  .alarm-word {
    font-size: 15px;
    line-height: 20px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  /* An octagon, so the warning reads by shape as well as colour. */
  .octagon {
    width: 40px;
    height: 40px;
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--onDanger);
    color: var(--danger);
    clip-path: polygon(30% 0, 70% 0, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0 70%, 0 30%);
  }
  .tagnote {
    margin-left: var(--s2);
    font-weight: 400;
    letter-spacing: 0;
    text-transform: none;
  }
  /* The ringing frequency is the one number a sound person reaches for, so it is the biggest thing here. */
  .ringhz {
    margin: var(--s1) 0 0;
    font-family: var(--mono);
    font-size: 64px;
    line-height: 64px;
    font-weight: 500;
    letter-spacing: -0.04em;
  }
  .ringnote {
    margin: 0;
    font-size: 15px;
    line-height: 20px;
    color: var(--dim);
  }
  .okmark {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 2px solid var(--good);
    color: var(--good);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .okmark.no {
    border-color: var(--warn);
    color: var(--warn);
    border-radius: 0;
    transform: rotate(45deg) scale(0.82);
  }
  .okmark.no :global(svg) {
    transform: rotate(-45deg);
  }
  /* The move: a drawing of the control and the words for it, side by side, read together. */
  .move-row {
    display: flex;
    align-items: center;
    gap: var(--s4);
    padding-top: var(--s3);
    border-top: 1.5px solid var(--line);
  }
  .move-row :global(svg) {
    flex: none;
    width: 36px;
    height: 72px;
  }
  .alarm .move-row :global(svg) {
    width: 40px;
    height: 80px;
  }
  .move-words {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .chline {
    display: flex;
    align-items: baseline;
    gap: var(--s2);
    min-width: 0;
  }
  .chline .amount {
    margin: 0 0 0 auto;
    padding-left: var(--s2);
    white-space: nowrap;
  }
  .ch {
    flex: none;
    font-size: 20px;
    line-height: 24px;
    font-weight: 750;
    letter-spacing: -0.01em;
  }
  /* The channel's name opens the line about the control, in full colour, so the volunteer can match it
     to the scribble strip. */
  .where .chname {
    font-weight: 600;
  }
  .cue .where .chname {
    color: var(--onAct);
  }
  .alarm .where .chname {
    color: var(--onDanger);
  }
  .move-words .where {
    font-size: 15px;
    line-height: 20px;
    font-weight: 500;
    color: var(--dim);
  }
  .amount {
    margin-top: var(--s1);
    font-family: var(--mono);
    font-size: 17px;
    line-height: 22px;
    font-weight: 600;
  }
  .spec {
    margin: 0;
    padding-top: var(--s3);
    border-top: 1px solid var(--line);
    display: grid;
    grid-template-columns: 72px minmax(0, 1fr);
    gap: var(--s2) var(--s3);
    align-items: baseline;
  }
  .answer.cue .spec .t-label {
    color: var(--dim);
  }
  .spec dt {
    margin: 0;
  }
  .spec dd {
    margin: 0;
  }
  .where {
    font-weight: 500;
  }
  .whyrow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    margin: calc(-1 * var(--s1)) 0;
  }
  .whyrow :global(.btn) {
    flex: none;
    width: auto;
    white-space: nowrap;
  }
  .whyrow .why {
    flex: 1 1 auto;
  }
  .why {
    margin: 0;
    padding: 0 var(--s1);
    min-width: 0;
    font-size: 15px;
    line-height: 22px;
    color: var(--dim);
  }
  .buttons {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    align-self: stretch;
  }
  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--s2);
  }
  /* Two buttons share a 328 px row at 360 px wide, so their side padding shrinks to keep each label on one line. */
  .pair :global(.btn) {
    padding: 0 var(--s2);
    font-size: 17px;
    white-space: nowrap;
  }
  /* During feedback the one button is the inverse of the page, the size of a palm. */
  .stop {
    min-height: 72px;
    border: 0;
    border-radius: 20px;
    background: var(--onDanger);
    color: var(--danger);
    font: inherit;
    font-size: 21px;
    font-weight: 750;
    letter-spacing: -0.01em;
    cursor: pointer;
  }
  .stop:focus-visible {
    outline: 3px solid var(--onDanger);
    outline-offset: 3px;
  }
  .after {
    margin: 0;
    font-size: 15px;
    line-height: 22px;
  }
  .notes {
    margin: 0;
  }
  .wait-note {
    margin: 0;
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  /* Each reading is a small meter: a matte tile, its label, its word and a bar against the right zone. */
  .tile {
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    padding: 14px 14px 16px;
    border: 1px solid var(--line);
    background: var(--surface);
    box-shadow: var(--lift);
    text-align: left;
    cursor: pointer;
    border-radius: var(--r-md);
    min-width: 0;
    color: var(--text);
  }
  .tile[aria-expanded="true"] {
    border-color: color-mix(in srgb, var(--text) 40%, transparent);
  }
  .tiles.wait .tile {
    opacity: 0.55;
  }
  .no-knob-toggle {
    min-height: 44px;
    border: 0;
    background: transparent;
    text-align: left;
    padding: 0;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .no-knob {
    min-height: 44px;
    border: 0;
    background: transparent;
    text-align: left;
    padding: 0;
    cursor: pointer;
  }
  .detail {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    padding: 0 var(--s1);
  }
  /* Feedback and Hearing share a row; each keeps at least half the column. */
  .board {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--s2);
  }
  .foot {
    display: flex;
    flex-direction: column;
    padding: 0 var(--s1);
  }
  /* The switch carries list-row padding for when it sits in a group; here it lines up with the link above. */
  .foot :global(.tg) {
    padding-left: 0;
    padding-right: 0;
  }
  .evidence {
    min-height: 48px;
    border: 0;
    background: transparent;
    padding: 0;
    text-align: left;
    color: var(--dim);
    font-weight: 500;
    text-decoration: underline;
    text-decoration-color: var(--line);
    text-underline-offset: 5px;
    cursor: pointer;
  }
  .numbers {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    padding-bottom: var(--s3);
  }
  .numbers h2,
  .numbers h3,
  .numbers p {
    margin: 0;
  }
  .nums {
    margin: 0;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--s2) var(--s3);
    font-size: 14px;
  }
  .nums dd {
    font-family: var(--mono);
  }
  .nums dt {
    color: var(--dim);
  }
  .nums dd {
    margin: 0;
    text-align: right;
  }
</style>
