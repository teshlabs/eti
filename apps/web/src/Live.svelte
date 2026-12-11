<script lang="ts">
  import { loudnessForMoment, type AnalysisFrame, type GuardIssue, type InstrumentState, type MomentState } from "@eti/engine";
  import type { Moment } from "@eti/ml";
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
  import Mark from "./Mark.svelte";
  import Learn from "./Learn.svelte";
  import { clarityAdvice, createClarityTracker, type BalanceTemplates, type ClarityReading } from "@eti/engine";
  import { createAdvisor } from "./lib/advisor";
  import { fixHeadline, fixViews } from "./lib/fixes";
  import { learnFromCard, learnFromNoKnob, learnFromRow, type LearnTopic } from "./lib/learn";
  import { profileFor, type MixerRecord } from "./lib/mixer-setup";
  import type { RoomRecord } from "./lib/room-store";
  import { advicePaused, liveNotices, splitNotices, type DecisionState, type ServiceLog, type WatchdogState } from "@eti/engine";
  import type { EnvironmentState } from "./lib/environment";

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
  const didIt = (): void => void (decision = advisor.didIt(now()));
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
  let momentOpen = $state(false);
  let openTile = $state<Tile["id"] | null>(null);

  // RTA drawing: 350 by 110, 30 dB either side of the middle, frequency on a log axis from 50 Hz to 20 kHz.
  const xFor = (hz: number): number => 5 + (Math.log(hz / 50) / Math.log(20000 / 50)) * 340;
  const yFor = (db: number): number => 55 - Math.max(-27, Math.min(27, db)) * 2;
  const line = (points: Array<{ hz: number; v: number }>): string => points.map((p, i) => `${i === 0 ? "M" : "L"}${xFor(p.hz).toFixed(1)} ${yFor(p.v).toFixed(1)}`).join(" ");
  const tileRows = (id: Tile["id"]): string[] => {
    const wanted = id === "voice" ? ["Voices"] : id === "band" ? ["Band"] : id === "low" ? ["Low end"] : [];
    return groups.filter((g) => wanted.includes(g.title)).flatMap((g) => g.rows.map((r) => `${r.name}: ${r.state}`));
  };
  const momentWordNow = $derived(moment?.moment ? momentLabel(moment.moment, venue) : "Listening");
</script>

{#if learning}
  <Learn topic={learning} onBack={() => (learning = null)} />
{:else}
<section class="live" class:saving>
  <header class="slim">
    <Mark size={22} />
    <span class="setup-name">{setupName}</span>
    <button type="button" class="moment-btn" aria-expanded={momentOpen} onclick={() => (momentOpen = !momentOpen)}>
      {momentWordNow}
    </button>
    <span class="listen-dot" class:off={!frame} role="img" aria-label={frame ? listeningLabel(frame.timeSeconds) : "Starting"}></span>
  </header>

  {#if momentOpen}
    <section class="moments" aria-label="What is happening now">
      <div class="moment-grid">
        {#each momentButtons(venue) as b (b.id)}
          <button type="button" class="moment" aria-pressed={moment?.moment === b.id} onclick={() => { onPickMoment(b.id); momentOpen = false; }}>{b.label}</button>
        {/each}
      </div>
      <span class="small dim">{momentNote}</span>
      {#if moment?.status === "manual"}
        <button type="button" class="textbtn" onclick={() => { onAutoMoment(); momentOpen = false; }}>
          Go back to automatic{moment.automatic ? ` (Etí hears ${momentLabel(moment.automatic, venue).toLowerCase()})` : ""}
        </button>
      {/if}
    </section>
  {/if}

  {#if split.primary}
    <section class="answer" class:act={split.primary.urgent} aria-live="polite">
      <p class="when">{split.primary.when}</p>
      <h1>{split.primary.title}</h1>
      <p class="dim body">{split.primary.body}</p>
      {#if split.primary.action}
        {@const act = split.primary.action}
        <div class="buttons"><button type="button" class="did" onclick={() => onNotice(act.id)}>{act.label}</button></div>
      {/if}
    </section>
  {:else}
    <section class="answer" class:act={answer.act} aria-live="polite">
      <h1>{answer.text}</h1>
      {#if answer.where}<p class="where">{answer.where}</p>{/if}
      {#if answer.card && answer.canDoIt}<p class="why dim">{answer.card.advice.reason}</p>{/if}
      {#if showNumbers && answer.card?.advice.numbers}<p class="engineer">{answer.card.advice.numbers}</p>{/if}
      {#if answer.note}
        <p class="listening"><span class="progress" aria-hidden="true"></span>{answer.note}</p>
      {/if}
      {#if answer.canDoIt && answer.card}
        {@const shown = answer.card}
        <div class="buttons">
          <button type="button" class="did" onclick={didIt}>I did it</button>
          <button type="button" class="show-where" onclick={() => (learning = learnFromCard(shown, profile))}>Show me where</button>
        </div>
      {/if}
      {#if front?.canUndo}
        <div class="buttons"><button type="button" class="did" onclick={undone}>I put it back</button></div>
      {/if}
      {#if waitingCount > 0 && answer.kind === "fix"}<p class="small dim">{waitingCount === 1 ? "One more after this." : `${waitingCount} more after this.`}</p>{/if}
      {#if fixNote && answer.kind === "good"}<p class="small dim">{fixNote}</p>{/if}
    </section>
  {/if}
  {#if split.notes.filter((n) => n.id !== "offline").length > 0}
    <p class="small dim notes">{split.notes.filter((n) => n.id !== "offline").map((n) => n.title).join(" · ")}</p>
  {/if}

  <section class="tiles" class:wait={waiting !== null} aria-label="How it sounds">
    {#each tiles as tile (tile.id)}
      <button type="button" class="tile" class:off={tile.state === "off"} aria-expanded={openTile === tile.id} onclick={() => (openTile = openTile === tile.id ? null : tile.id)}>
        <span class="tile-name">{tile.name}</span>
        <span class="tile-word">{tile.word}</span>
        {#if tile.bar}
          <span class="bar-track" aria-hidden="true">
            <span class="bar-zone" style:left="{tile.bar.zoneLeft}%" style:width="{tile.bar.zoneWidth}%"></span>
            <span class="bar-level" style:left="{tile.bar.level}%"></span>
          </span>
        {/if}
      </button>
    {/each}
  </section>
  {#if waiting}<p class="small dim wait-note">{waiting.note}</p>{/if}
  {#each decision.noKnob as item (item.problemId)}
    <button type="button" class="no-knob dim" onclick={() => (learning = learnFromNoKnob(item))}>{item.title}. {item.note}.</button>
  {/each}
  {#if openTile}
    <section class="detail" aria-live="polite">
      {#if openTile === "loud"}
        <p>{programPresent ? (word ?? "Waiting for sound.") : "Nothing playing."}</p>
        {#if level !== null}<p class="engineer">{Math.round(level)} dB(A) now{programPresent ? "" : ", room noise"}</p>{:else}<button class="textbtn" onclick={onCalibrate}>{offsetDb === null ? "Calibrate to see dB" : "Waiting for sound"}</button>{/if}
      {:else if openTile === "words"}
        {#if clarity && clarity.word !== "Clear"}<p>{clarityAdvice(clarity.cause, mainWord)}</p>{:else if clarity}<p>People in the seats should follow the words.</p>{:else}<p class="dim">Etí listens for a few phrases first.</p>{/if}
        {#if showNumbers && tiles.find((x) => x.id === "words")?.engineer}<p class="engineer">{tiles.find((x) => x.id === "words")?.engineer}</p>{/if}
      {:else}
        {#each tileRows(openTile) as r (r)}<p>{r}</p>{:else}<p class="dim">Nothing counted for this in Setup.</p>{/each}
        {#if openTile === "low" && tone && programPresent}<p class="engineer">Low zone {tone.zones[0]!.deviationDb >= 0 ? "+" : ""}{tone.zones[0]!.deviationDb.toFixed(1)} dB from the target</p>{/if}
      {/if}
    </section>
  {/if}

  <section class="lines">
    <div class="line-row" class:wait={waiting !== null}>
      <span class="line-name">Ears</span>
      <span class="line-word">{offsetDb === null ? "Needs calibration" : `${earsWord(shownDose)}, ${earsNote(shownDose).toLowerCase()}`}</span>
    </div>
    <div class="line-row">
      <span class="line-name">Feedback watch</span>
      <span class="line-word" class:act={feedback?.needsAction}>{watch}</span>
    </div>
  </section>

  {#if showNumbers}
    <section class="numbers" aria-label="Numbers">
      <h2>{numbersHeading(programPresent)}</h2>
      <dl>
        {#each numbers as row, i (i)}<dt>{row.label}</dt><dd>{row.value}{#if row.note}<span class="small dim note">{row.note}</span>{/if}</dd>{/each}
      </dl>
      <h3>Spectrum, raw</h3>
      <p class="small dim">Third-octave levels with the energy summed across each band, as the mic hears them. Only DC and sub-20 Hz are removed.</p>
      <dl>
        {#each bandRows as row (row.hz)}<dt>{row.hz} Hz</dt><dd>{row.value}</dd>{/each}
      </dl>
      {#if rta}
        <svg width="100%" viewBox="0 0 350 110" role="img" aria-label="Third-octave curve against the target">
          {#if programPresent}<path d={line(rta.filter((p) => !Number.isNaN(p.targetDb)).map((p) => ({ hz: p.hz, v: p.targetDb })))} fill="none" stroke="#8a8980" stroke-width="1.5" stroke-dasharray="5 5" />{/if}
          <path d={line(rta.map((p) => ({ hz: p.hz, v: p.levelDb })))} fill="none" stroke="#ecebe6" stroke-width="2" />
        </svg>
        <p class="small dim">{programPresent ? "Line is the room, dashes are the target. 50 Hz to 20 kHz." : "Room noise: nothing is playing, so there is no target. 50 Hz to 20 kHz."}</p>
      {/if}
      <p class="small dim">{note ?? (confidence ? `Etí's confidence is ${confidence.toLowerCase()}.` : "")}</p>
    </section>
  {/if}

  <footer class="foot">
    <button type="button" class="switch-row" role="switch" aria-checked={showNumbers} onclick={() => onShowNumbers(!showNumbers)}>
      <span>Show numbers</span>
      <span class="switch" class:on={showNumbers} aria-hidden="true"><span class="knob"></span></span>
    </button>
    <button type="button" class="end" onclick={onStop}>End service</button>
  </footer>
</section>
{/if}

<style>
  .numbers dd .note {
    display: block;
  }

  .live {
    display: flex;
    flex-direction: column;
    gap: 28px;
  }
  .live.saving {
    filter: brightness(0.7);
  }
  .slim {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
  }
  .setup-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 15px;
    color: var(--dim);
  }
  .moment-btn {
    min-height: 44px;
    padding: 0 4px;
    background: transparent;
    border: 0;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
  }
  .listen-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--text);
    flex: none;
  }
  .listen-dot.off {
    background: var(--border);
  }
  .moments {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .moment-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .moment {
    min-height: 44px;
    border-radius: 12px;
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
  .moment[aria-pressed="true"] {
    background: var(--text);
    color: var(--bg);
    border-color: var(--text);
  }
  .textbtn {
    align-self: flex-start;
    min-height: 44px;
    padding: 0;
    background: transparent;
    border: 0;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    text-decoration: underline;
    cursor: pointer;
  }
  .answer {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 8px 0 0;
  }
  .answer h1 {
    margin: 0;
    font-size: 34px;
    line-height: 38px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .answer.act h1 {
    color: var(--accent);
  }
  .when {
    margin: 0;
    font-size: 13px;
    color: var(--dim);
  }
  .body,
  .where,
  .why {
    margin: 0;
    font-size: 16px;
    line-height: 22px;
  }
  .engineer {
    margin: 0;
    font-size: 15px;
    line-height: 20px;
    color: var(--dim);
    font-variant-numeric: tabular-nums;
  }
  .listening {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 16px;
    color: var(--dim);
  }
  /* A steady line, not a spinner: it only says the ears are on, and it does not move with the sound. */
  .progress {
    display: inline-block;
    width: 28px;
    height: 2px;
    background: var(--dim);
  }
  .buttons {
    display: flex;
    gap: 10px;
    padding-top: 6px;
  }
  .did {
    flex: 1;
    min-height: 52px;
    border-radius: 12px;
    border: 0;
    background: var(--accent);
    color: var(--bg);
    font: inherit;
    font-size: 17px;
    font-weight: 600;
    cursor: pointer;
  }
  .no-knob {
    min-height: 44px;
    text-align: left;
    background: transparent;
    border: 0;
    padding: 0 2px;
    font: inherit;
    font-size: 14px;
    text-decoration: underline;
  }
  .show-where {
    flex: 1;
    min-height: 52px;
    border-radius: 12px;
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 16px;
    cursor: pointer;
  }
  .notes {
    margin: -12px 0 0;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    border-top: 1px solid var(--rule);
  }
  .tile:nth-child(5) {
    grid-column: 1 / -1;
  }
  .tile {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    min-height: 96px;
    padding: 16px 12px 14px 0;
    background: transparent;
    border: 0;
    border-bottom: 1px solid var(--rule);
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .tile:nth-child(even) {
    padding-left: 16px;
    border-left: 1px solid var(--rule);
  }
  .tile-name {
    font-size: 13px;
    color: var(--dim);
  }
  .tile-word {
    font-size: 20px;
    line-height: 24px;
    font-weight: 500;
  }
  /* Orange is for asking the volunteer to act. A tile word is a reading, so it is never orange; off-target is told by weight. */
  .tile.off .tile-word {
    font-weight: 700;
  }
  /* Stepped back, not hidden: still readable at 4.5 to 1, but plainly not the thing to look at. */
  .tiles.wait,
  .line-row.wait {
    opacity: 0.6;
  }
  .bar-track {
    position: relative;
    align-self: stretch;
    height: 4px;
    margin-top: auto;
    background: var(--rule);
    border-radius: 2px;
  }
  .bar-zone {
    position: absolute;
    top: -2px;
    bottom: -2px;
    background: var(--border-strong);
    border-radius: 2px;
  }
  .bar-level {
    position: absolute;
    top: -3px;
    width: 3px;
    height: 10px;
    margin-left: -1px;
    background: var(--text);
    border-radius: 1px;
  }
  .detail {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: -14px;
  }
  .detail p {
    margin: 0;
    font-size: 16px;
  }
  .lines {
    display: flex;
    flex-direction: column;
  }
  .line-row {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 0;
    border-top: 1px solid var(--rule);
    font-size: 16px;
  }
  .line-name {
    color: var(--dim);
  }
  .line-word {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .line-word.act {
    color: var(--accent);
  }
  .numbers {
    display: flex;
    flex-direction: column;
    gap: 10px;
    border-top: 1px solid var(--rule);
    padding-top: 16px;
  }
  .numbers h2 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--dim);
  }
  .numbers dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 8px 12px;
    margin: 0;
    font-size: 15px;
    font-variant-numeric: tabular-nums;
  }
  .numbers dt {
    color: var(--dim);
  }
  .numbers dd {
    margin: 0;
    text-align: right;
  }
  .foot {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    border-top: 1px solid var(--rule);
    padding-top: 8px;
  }
  .switch-row {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    background: transparent;
    border: 0;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
    padding: 0;
  }
  .switch {
    position: relative;
    width: 44px;
    height: 26px;
    border-radius: 999px;
    background: var(--border);
    flex: none;
  }
  /* The switch is a setting, not an alert, so it is light and not orange. */
  .switch.on {
    background: var(--text);
  }
  .switch .knob {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--bg);
  }
  .switch.on .knob {
    left: 21px;
  }
  .end {
    min-height: 44px;
    padding: 0 16px;
    border-radius: 999px;
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
</style>
