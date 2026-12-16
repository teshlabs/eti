<script lang="ts">
  import { loudnessForMoment, type AnalysisFrame, type GuardIssue, type InstrumentState, type MomentState } from "@eti/engine";
  import { frameFromReadings, type InstrumentFrame, type Moment } from "@eti/ml";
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
  import { answerFor, feedbackWatchWord, bandLines, numberLines, numbersHeading, readingsWait, rtaView, tilesFor, type Tile } from "./lib/answer";
  import Learn from "./Learn.svelte";
  import { clarityAdvice, createClarityTracker, type BalanceTemplates, type ClarityReading } from "@eti/engine";
  import { createAdvisor } from "./lib/advisor";
  import { fixHeadline, fixViews } from "./lib/fixes";
  import { learnFromCard, learnFromNoKnob, learnFromRow, type LearnTopic } from "./lib/learn";
  import { profileFor, type MixerRecord } from "./lib/mixer-setup";
  import type { RoomRecord } from "./lib/room-store";
  import { advicePaused, liveNotices, splitNotices, type DecisionState, type ServiceLog, type WatchdogState } from "@eti/engine";
  import type { EnvironmentState } from "./lib/environment";
  import { Banner, Button, Hearing, Icon, Listening, ProgressBar, RoomStrip, Toggle } from "./ui";
  import Sheet from "./ui/Sheet.svelte";
  import { forFixResult, light as hapticDidIt, medium as hapticFeedback } from "./lib/haptics";

  let {
    frame,
    offsetDb,
    setup,
    setupName,
    balance = null,
    balanceAdvice = false,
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
  }: {
    frame: AnalysisFrame | null;
    offsetDb: number | null;
    setup: InputsRecord;
    /** The name of the setup that is listening, shown in the slim bar. */
    setupName: string;
    /** What the band sounds like in this room, from the line check. Null: the band tile says Not sure. */
    balance?: BalanceTemplates | null;
    balanceAdvice?: boolean;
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

  $effect(() => {
    if (!frame) return;
    if (restartCount !== seenRestarts) {
      // The engine's clock started again at zero, so the advice and the time step start fresh.
      seenRestarts = restartCount;
      advisor.reset();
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
    decision = advisor.update({ frame, moment, instruments, offsetDb, doseFraction: dose, room, mixer, mainWord, balance, balanceAdvice });
    programPresent = advisor.program().programPresent;
    extraIssues = advisor.extraGuardIssues();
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
  const confidence = $derived(frame ? confidenceWord(frame.guard.confidence) : null);

  const tone = $derived(frame ? toneView(frame.bands.centres, frame.bands.levelsDb) : null);
  const heard = $derived(heardFrame ?? (instruments ? frameFromReadings(frame?.timeSeconds ?? 0, instruments) : null));
  const groups = $derived(liveRows({ setup, instruments, frame, programPresent }));
  const momentNote = $derived(
    moment === null || moment.moment === null
      ? recognition === "failed" ? "Not available right now" : "Listening for it"
      : moment.status === "manual" ? "Set by you" : moment.status === "guess" ? "Picked up automatically, checking" : "Picked up automatically",
  );

  const judged = $derived(frame && extraIssues.length > 0 ? { ...frame, guard: { ...frame.guard, issues: [...frame.guard.issues, ...extraIssues.filter((i) => !frame.guard.issues.includes(i))], confidence: Math.min(frame.guard.confidence, 0.2) } } : frame);
  const answer = $derived(answerFor({ frame: judged, decision, level, moment: moment?.moment ?? null, programPresent }));
  const tiles = $derived(tilesFor({ programPresent, frame, decision, level, moment: moment?.moment ?? null, boom: tone?.zones[0] ?? null, toleranceDb: TOLERANCE_DB, balance: { taught: balance !== null, reading: advisor.balanceReading() }, clarity: { hasRoom: room?.summary != null, reading: clarity } }));
  const waiting = $derived(readingsWait(frame, decision));
  const front = $derived(fixes.find((f) => f.kind === "active") ?? fixes[0] ?? null);
  const waitingCount = $derived(fixes.filter((f) => f.kind === "waiting").length);
  const watch = $derived(feedbackWatchWord(frame?.feedback ?? null));
  const rta = $derived(frame ? rtaView(frame.bands.centres, frame.bands.levelsDb) : null);
  const numbers = $derived(frame ? numberLines(frame, offsetDb) : []);
  const bandRows = $derived(frame ? bandLines(frame.bands.centres, frame.bands.levelsDb) : []);
  let sheetOpen = $state(false);
  let openTile = $state<Tile["id"] | null>(null);
  let noKnobOpen = $state(false);

  // A short haptic the moment feedback takes the screen over, not on every frame it stays that way.
  let wasFeedback = false;
  $effect(() => {
    const isFeedback = answer.kind === "feedback";
    if (isFeedback && !wasFeedback) hapticFeedback();
    wasFeedback = isFeedback;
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
  const momentWordNow = $derived(moment?.moment ? momentLabel(moment.moment, venue) : "Listening");
</script>

{#if learning}
  <Learn topic={learning} onBack={() => (learning = null)} />
{:else}
<section class="page live" class:saving class:alarm={answer.kind === "feedback"}>
  <header class="head">
    <div class="who">
      <h1 class="t-small setupname">{setupName}</h1>
      <p class="t-small dim">{frame ? listeningLabel(frame.timeSeconds) : "Starting"}</p>
    </div>
    <button type="button" class="momentchip pill" aria-haspopup="dialog" aria-expanded={sheetOpen} onclick={() => (sheetOpen = !sheetOpen)}>
      <span class="t-label dim">Now</span>
      <span class="mw">{momentWordNow}</span>
    </button>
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
    <Button variant="danger" onclick={() => { sheetOpen = false; onStop(); }}>End service</Button>
  </Sheet>

  {#if split.primary}
    {@const n = split.primary}
    <section class="notice" class:urgent={n.urgent} aria-live="polite">
      <p class="t-label dim">{n.when}</p>
      <p class="notice-title t-card">{n.title}</p>
      <p class="t-small dim">{n.body}</p>
      {#if n.action}
        <Button onclick={() => onNotice(n.action!.id)}>{n.action.label}</Button>
      {/if}
    </section>
  {/if}

  <!-- The answer is the first thing and the biggest: whether things are fine, and if not, the one thing to do. -->
  <section class="answer {answer.kind}" class:act={answer.act} aria-live="polite">
    {#if answer.kind === "fix"}
      <p class="t-label tag"><Icon name="alert" size={16} /> Do this now</p>
    {:else if answer.kind === "feedback"}
      <p class="t-label tag danger"><Icon name="alert" size={16} /> Feedback{#if answer.note}<span class="tagnote">{answer.note}</span>{/if}</p>
    {:else if answer.kind === "good"}
      <span class="okmark"><Icon name="check" size={40} label="All good" /></span>
    {:else if answer.kind === "result"}
      <span class="okmark small-ok" class:no={front?.tone !== "good"}>{#if front?.tone === "good"}<Icon name="check" size={28} label="Better" />{:else}<Icon name="alert" size={28} label="Not better" />{/if}</span>
    {:else if answer.kind === "checking" && front}
      <p class="t-label tag">Checking</p>
    {/if}
    <p class="answer-text" role="heading" aria-level="1">{answer.text}</p>
    {#if answer.kind === "checking" && front?.card.windowSeconds}
      <ProgressBar windowMs={front.card.windowSeconds * 1000} />
    {/if}
    {#if answer.where}<p class="t-body where">{answer.where}</p>{/if}
    {#if answer.card && answer.canDoIt}<p class="t-small dim">{answer.card.advice.reason}</p>{/if}
    {#if showNumbers && answer.card?.advice.numbers}<p class="t-small dim engineer num">{answer.card.advice.numbers}</p>{/if}
    {#if answer.note && answer.kind !== "feedback"}
      <p class="t-small dim listening">{answer.note}</p>
    {/if}
    {#if answer.canDoIt && answer.card}
      {@const shown = answer.card}
      <div class="buttons">
        <Button variant="primary" size="lg" onclick={didIt}>I did it</Button>
        {#if answer.kind !== "feedback"}
          <Button onclick={() => (learning = learnFromCard(shown, profile))}>Show me where</Button>
        {/if}
      </div>
    {/if}
    {#if front?.canUndo}
      <div class="buttons"><Button variant="primary" onclick={undone}>I put it back</Button></div>
    {/if}
    {#if waitingCount > 0 && answer.kind === "fix"}<p class="t-small dim">{waitingCount === 1 ? "One more after this." : `${waitingCount} more after this.`}</p>{/if}
    {#if fixNote && answer.kind === "good"}<p class="t-small dim">{fixNote}</p>{/if}
  </section>
  {#if split.notes.filter((n) => n.id !== "offline").length > 0}
    <p class="t-small dim notes">{split.notes.filter((n) => n.id !== "offline").map((n) => n.title).join(" · ")}</p>
  {/if}

  <Listening {bars} active={micPermission !== "denied"} word={answer.kind === "feedback" ? "Watching" : "Listening"} />

  <Hearing frame={heard} />

  <section class="tiles" class:wait={waiting !== null} aria-label="How it sounds">
    {#each tiles as tile (tile.id)}
      <button type="button" class="tile" class:off={tile.state === "off"} aria-expanded={openTile === tile.id} onclick={() => (openTile = openTile === tile.id ? null : tile.id)}>
        <RoomStrip label={tile.name} word={tile.word} at={tile.bar ? tile.bar.level : null} off={tile.state === "off"} zoneLeft={tile.bar?.zoneLeft ?? 34} zoneWidth={tile.bar?.zoneWidth ?? 32} />
      </button>
    {/each}
  </section>
  {#if waiting}<p class="t-small dim wait-note">{waiting.note}</p>{/if}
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
  {#if openTile}
    <section class="detail panel" aria-live="polite">
      {#if openTile === "loud"}
        <p class="t-body">{programPresent ? (word ?? "Waiting for sound.") : "Nothing playing."}</p>
        {#if level !== null}<p class="t-small dim engineer num">{Math.round(level)} dB(A) now{programPresent ? "" : ", room noise"}</p>{:else}<Button variant="quiet" size="sm" onclick={onCalibrate}>{offsetDb === null ? "Calibrate to see dB" : "Waiting for sound"}</Button>{/if}
      {:else if openTile === "words"}
        {#if clarity && clarity.word !== "Clear"}<p class="t-body">{clarityAdvice(clarity.cause, mainWord)}</p>{:else if clarity}<p class="t-body">People in the seats should follow the words.</p>{:else}<p class="t-body dim">Etí listens for a few phrases first.</p>{/if}
        {#if showNumbers && tiles.find((x) => x.id === "words")?.engineer}<p class="t-small dim engineer num">{tiles.find((x) => x.id === "words")?.engineer}</p>{/if}
      {:else}
        {#each tileRows(openTile) as r (r)}<p class="t-body">{r}</p>{:else}<p class="t-body dim">Nothing counted for this in Setup.</p>{/each}
        {#if openTile === "low" && tone && programPresent}<p class="t-small dim engineer num">Low zone {tone.zones[0]!.deviationDb >= 0 ? "+" : ""}{tone.zones[0]!.deviationDb.toFixed(1)} dB from the target</p>{/if}
      {/if}
    </section>
  {/if}

  <section class="lines">
    <div class="line-row" class:wait={waiting !== null}>
      <span class="t-small dim line-name">Ears</span>
      <span class="line-word">{offsetDb === null ? "Needs calibration" : `${earsWord(shownDose)}, ${earsNote(shownDose).toLowerCase()}`}</span>
    </div>
    <div class="line-row">
      <span class="t-small dim line-name">Feedback watch</span>
      <span class="line-word" class:act={feedback?.needsAction}>{watch}</span>
    </div>
  </section>

  {#if showNumbers}
    <section class="numbers panel" aria-label="Numbers">
      <h2 class="t-card">{numbersHeading(programPresent)}</h2>
      <dl>
        {#each numbers as row, i (i)}<dt>{row.label}</dt><dd class="num">{row.value}{#if row.note}<span class="t-small dim note">{row.note}</span>{/if}</dd>{/each}
      </dl>
      <h3 class="t-label dim">Spectrum, raw</h3>
      <p class="t-small dim">Third-octave levels with the energy summed across each band, as the mic hears them. Only DC and sub-20 Hz are removed.</p>
      <dl>
        {#each bandRows as row (row.hz)}<dt>{row.hz} Hz</dt><dd class="num">{row.value}</dd>{/each}
      </dl>
      {#if rta}
        <svg width="100%" viewBox="0 0 350 110" role="img" aria-label="Third-octave curve against the target">
          {#if programPresent}<path d={line(rta.filter((p) => !Number.isNaN(p.targetDb)).map((p) => ({ hz: p.hz, v: p.targetDb })))} fill="none" stroke="var(--faint)" stroke-width="1.5" stroke-dasharray="5 5" />{/if}
          <path d={line(rta.map((p) => ({ hz: p.hz, v: p.levelDb })))} fill="none" stroke="var(--text)" stroke-width="2" />
        </svg>
        <p class="t-small dim">{programPresent ? "Line is the room, dashes are the target. 50 Hz to 20 kHz." : "Room noise: nothing is playing, so there is no target. 50 Hz to 20 kHz."}</p>
      {/if}
      <p class="t-small dim">{note ?? (confidence ? `Etí's confidence is ${confidence.toLowerCase()}.` : "")}</p>
    </section>
  {/if}

  <footer class="foot">
    <Toggle label="Show numbers" checked={showNumbers} onchange={onShowNumbers} />
  </footer>
</section>
{/if}

<style>
  .live {
    padding-top: var(--s2);
  }
  .live.saving {
    filter: brightness(0.7);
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
  }
  .setupname {
    font-weight: 600;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .momentchip {
    min-height: 44px;
    padding: 0 var(--s3);
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    border: 1px solid var(--faint);
    border-radius: var(--r-md);
    background: var(--raised);
    cursor: pointer;
    text-align: left;
  }
  .mw {
    font-size: 14px;
    font-weight: 600;
  }
  .moment-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--s2);
  }
  .moment {
    min-height: 48px;
    border-radius: var(--r-md);
    border: 1px solid var(--faint);
    background: transparent;
    color: var(--text);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }
  .moment[aria-pressed="true"] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--onAccent);
  }
  .notice {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    padding: var(--s4);
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
  .notice.urgent {
    border-color: var(--warn);
    background: var(--warnSoft);
  }
  .notice-title {
    margin: 0;
  }

  /* The answer: a flat panel whose edge says what kind of answer it is. */
  .answer {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    padding: var(--s5) var(--s4) var(--s4);
  }
  .answer.good {
    border-color: var(--good);
    background: var(--goodSoft);
    align-items: flex-start;
  }
  .answer.fix,
  .answer.checking {
    border-color: var(--accent);
  }
  .answer.feedback {
    border-color: var(--danger);
    background: var(--dangerSoft);
    border-width: 2px;
  }
  .answer-text {
    margin: 0;
    font-size: 28px;
    line-height: 32px;
    font-weight: 700;
    letter-spacing: -0.015em;
  }
  .answer.feedback .answer-text {
    font-size: 32px;
    line-height: 36px;
  }
  .tag {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    color: var(--accent);
  }
  .tag.danger {
    color: var(--danger);
  }
  .tagnote {
    margin-left: var(--s2);
    text-transform: none;
    letter-spacing: 0;
    font-weight: 400;
    color: var(--dim);
  }
  .okmark {
    width: 56px;
    height: 56px;
    border-radius: 50%;
    border: 2px solid var(--good);
    color: var(--good);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .okmark.small-ok {
    width: 44px;
    height: 44px;
  }
  .okmark.no {
    border-color: var(--warn);
    color: var(--warn);
  }
  .where {
    font-weight: 600;
  }
  .buttons {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    margin-top: var(--s2);
  }
  .answer.good .buttons,
  .answer .buttons {
    align-self: stretch;
  }
  .notes {
    margin-top: calc(var(--s2) * -1);
  }
  /* When feedback is ringing, everything else steps back so the one problem is unmistakable. */
  .alarm .tiles,
  .alarm .lines {
    opacity: 0.55;
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--s3);
  }
  .tile {
    padding: 0;
    border: 0;
    background: transparent;
    text-align: left;
    cursor: pointer;
    border-radius: var(--r-lg);
    min-width: 0;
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
  }
  .lines {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
  }
  .line-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--s3);
    min-height: 56px;
    padding: var(--s3) var(--s4);
  }
  .line-row + .line-row {
    border-top: 1px solid var(--line);
  }
  .line-row.wait {
    opacity: 0.55;
  }
  .line-word {
    text-align: right;
    font-weight: 600;
  }
  .line-word.act {
    color: var(--danger);
  }
  dl {
    margin: 0;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--s2) var(--s3);
    font-size: 14px;
  }
  dt {
    color: var(--dim);
  }
  dd {
    margin: 0;
    text-align: right;
  }
  dd .note {
    display: block;
  }
  .numbers h3 {
    margin: var(--s2) 0 0;
  }
  .foot {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
  }
</style>
