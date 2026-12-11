<script lang="ts">
  import { loudnessForMoment, type AnalysisFrame, type InstrumentState, type MomentState } from "@eti/engine";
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
  import { toneView } from "./lib/tone";
  import Learn from "./Learn.svelte";
  import { createAdvisor } from "./lib/advisor";
  import { fixHeadline, fixViews } from "./lib/fixes";
  import { learnFromCard, learnFromRow, type LearnTopic } from "./lib/learn";
  import { profileFor, type MixerRecord } from "./lib/mixer-setup";
  import type { RoomRecord } from "./lib/room-store";
  import { advicePaused, liveNotices, splitNotices, type DecisionState, type ServiceLog, type WatchdogState } from "@eti/engine";
  import type { EnvironmentState } from "./lib/environment";

  let {
    frame,
    offsetDb,
    setup,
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
  const advisor = createAdvisor();
  let decision = $state.raw<DecisionState>(advisor.state());
  let learning = $state.raw<LearnTopic | null>(null);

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
    decision = advisor.update({ frame, moment, instruments, offsetDb, doseFraction: dose, room, mixer, mainWord });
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
  const groups = $derived(liveRows({ setup, instruments, frame }));
  const momentNote = $derived(
    moment === null || moment.moment === null
      ? recognition === "failed" ? "Not available right now" : "Listening for it"
      : moment.status === "manual" ? "Set by you" : moment.status === "guess" ? "Picked up automatically, checking" : "Picked up automatically",
  );

  // Chart: 350 by 90, 12 dB either side of the middle, five evenly spaced points.
  const X = [35, 105, 175, 245, 315];
  const yFor = (db: number): number => 45 - Math.max(-12, Math.min(12, db)) * 3.5;
  const curve = (values: number[]): string => values.map((v, i) => `${i === 0 ? "M" : "L"}${X[i]} ${yFor(v).toFixed(1)}`).join(" ");

  const verdict = $derived.by(() => {
    if (!frame) return "Starting to listen";
    if (feedback?.needsAction) return "Feedback is ringing";
    if (note) return "Etí is not sure right now";
    if (word === null) return offsetDb === null ? "Listening to the room" : "Waiting for sound";
    if (levelVerdict === "too-loud") return "The room is too loud";
    if (levelVerdict === "too-quiet") return "The room is too quiet";
    return word === "Loud" ? "The room is loud" : "The room sounds fine";
  });
  const verdictNote = $derived.by(() => {
    if (!frame) return "";
    if (feedback?.needsAction) return feedback.word + ". Pull that channel down or the mic back from the speaker.";
    if (note) return note;
    if (offsetDb === null) return "Calibrate this phone to see the level in dB.";
    return word === null ? "" : `${word} for the room.`;
  });
</script>

{#if learning}
  <Learn topic={learning} onBack={() => (learning = null)} />
{:else}
<section class="stack" class:saving>
  <div class="bar">
    <div class="state">
      <span class="dot" aria-hidden="true"></span>
      <span class="state-text">{frame ? listeningLabel(frame.timeSeconds) : "Listening"}</span>
    </div>
    <button class="pill" onclick={onStop}>End service</button>
  </div>

  <div class="chips">
    <span class="chip">{environment.online ? "Works offline" : "Offline: meters and tips still work"}</span>
    {#if confidence}<span class="chip">Confidence: {confidence}</span>{/if}
    {#if recognition === "loading"}<span class="chip">Learning what is playing…</span>
    {:else if recognition === "failed"}<span class="chip">Moment detection is off</span>{/if}
  </div>

  <section class="moments">
    <div class="group-head">
      <h2>Right now</h2>
      <span class="small dim">{momentNote}</span>
    </div>
    <div class="moment-grid">
      {#each momentButtons(venue) as b (b.id)}
        <button type="button" class="moment" aria-pressed={moment?.moment === b.id} onclick={() => onPickMoment(b.id)}>{b.label}</button>
      {/each}
    </div>
    {#if moment?.status === "manual"}
      <button type="button" class="textbtn" onclick={onAutoMoment}>
        Go back to automatic{moment.automatic ? ` (Etí hears ${momentLabel(moment.automatic, venue).toLowerCase()})` : ""}
      </button>
    {/if}
  </section>

  {#if split.primary}
    <section class="verdict notice-card" class:urgent={split.primary.urgent} aria-live="polite">
      <span class="small dim">{split.primary.when}</span>
      <h1 class:action={split.primary.urgent}>{split.primary.title}</h1>
      <p class="dim">{split.primary.body}</p>
      {#if split.primary.action}
        {@const act = split.primary.action}
        <button type="button" class="done" onclick={() => onNotice(act.id)}>{act.label}</button>
      {/if}
    </section>
  {:else}
    <section class="verdict" aria-live="polite">
      <h1>{verdict}</h1>
      {#if verdictNote}<p class="dim">{verdictNote}</p>{/if}
    </section>
  {/if}
  {#if split.notes.filter((n) => n.id !== "offline").length > 0}
    <div class="chips">
      {#each split.notes.filter((n) => n.id !== "offline") as n (n.id)}<span class="chip" title={n.body}>{n.title}</span>{/each}
    </div>
  {/if}

  <section class="fixes" aria-live="polite">
    <h2>Fix now, one at a time</h2>
    {#if fixNote && !split.primary}
      <p class="dim">{fixNote}</p>
    {/if}
    {#each fixes as f (f.id)}
      <div class="fix" class:active={f.kind === "active"} class:waiting={f.kind === "waiting"}>
        <div class="fix-body">
          <span class="mark" aria-hidden="true">{f.mark}</span>
          <div class="fix-text">
            <span class="fix-title">{f.title}</span>
            <span class="fix-how dim">{f.how}</span>
            {#if f.kind === "active"}<span class="fix-where">{f.where}</span>{/if}
          </div>
        </div>
        {#if f.kind === "active"}
          <div class="fix-actions">
            <button type="button" class="done" onclick={didIt}>I did it</button>
            <button type="button" class="where" onclick={() => (learning = learnFromCard(f.card, profile))}>Show me where</button>
          </div>
        {/if}
        {#if f.status}
          <span class="fix-status" class:good={f.tone === "good"} class:bad={f.tone === "bad"}>{f.status}</span>
        {/if}
        {#if f.canUndo}
          <div class="fix-actions">
            <button type="button" class="done" onclick={undone}>I put it back</button>
          </div>
        {/if}
      </div>
    {/each}
  </section>

  <section class="grid">
    <div class="tile">
      <h2>How loud</h2>
      {#if level !== null}
        <div class="big"><span>{Math.round(level)}</span><span class="unit dim">dB</span></div>
        <span class="small">{word}</span>
      {:else}
        <div class="big"><span>--</span></div>
        <button class="textbtn" onclick={onCalibrate}>{offsetDb === null ? "Calibrate to see dB" : "Waiting for sound"}</button>
      {/if}
    </div>
    <div class="tile">
      <h2>Feedback</h2>
      <div class="track" role="img" aria-label={feedback?.word ?? "Clear"}>
        <div class="fill" style:width="{(feedback?.fill ?? 0) * 100}%"></div>
      </div>
      <span class="small" class:action={feedback?.needsAction}>{feedback?.word ?? "Clear"}</span>
    </div>
  </section>

  {#each groups as group (group.title)}
    <section class="group">
      <h2 class="group-title">{group.title}</h2>
      {#each group.rows as row (row.id)}
        <button type="button" class="meter-row" onclick={() => (learning = learnFromRow(row, profile, decision.cards))}>
          <div class="row">
            <span>{row.name}</span>
            <span class="status" class:action={row.state === "Too quiet" || row.state === "Too loud"}>{row.state} ›</span>
          </div>
          {#if row.bar}
            <div class="bar-track" aria-hidden="true">
              <div class="bar-zone" style:left="{row.bar.zoneLeft}%" style:width="{row.bar.zoneWidth}%"></div>
              <div class="bar-level" class:off={row.state === "Too quiet" || row.state === "Too loud"} style:width="{row.bar.level}%"></div>
            </div>
          {:else if row.note}
            <span class="small dim">{row.note}</span>
          {/if}
        </button>
      {/each}
    </section>
  {/each}

  <section class="group">
    <div class="group-head">
      <h2 class="group-title">Tone</h2>
      <span class="small dim">Line = room, dashes = good</span>
    </div>
    {#if tone}
      <svg width="100%" viewBox="0 0 350 90" role="img" aria-label={tone.summary ?? "Tone of the room is balanced"}>
        <path d={curve(tone.zones.map((z) => z.targetDb))} fill="none" stroke="#8a8980" stroke-width="1.5" stroke-dasharray="5 5" />
        <path d={curve(tone.zones.map((z) => z.relativeDb))} fill="none" stroke="#ecebe6" stroke-width="2" />
      </svg>
      <div class="zones">
        {#each tone.zones as zone (zone.name)}
          <span class:action={zone.name === tone.worst}>{zone.name}</span>
        {/each}
      </div>
      <p class="dim">{tone.summary ?? "The balance is fine."}</p>
    {:else}
      <p class="dim">Waiting for sound.</p>
    {/if}
  </section>

  <section class="ears">
    <h2>Ears in the room</h2>
    {#if offsetDb === null}
      <span class="small dim">Needs calibration to count.</span>
    {:else}
      <span class="word">{earsWord(shownDose)}</span>
      <span class="small dim">{earsNote(shownDose)}</span>
    {/if}
  </section>
</section>
{/if}

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
  }
  .state {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .state-text {
    font-weight: 600;
    font-size: 17px;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--text);
  }
  .pill {
    min-height: 44px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chip {
    font-size: 13px;
    color: var(--dim);
    border: 1px solid var(--border-strong);
    border-radius: 999px;
    padding: 4px 10px;
  }
  .stack.saving {
    filter: brightness(0.7);
  }
  .notice-card {
    gap: 6px;
  }
  .notice-card.urgent {
    border: 1.5px solid #ff5a1f;
  }
  .notice-card .done {
    align-self: flex-start;
    margin-top: 4px;
  }
  .verdict {
    background: var(--panel);
    border-radius: 14px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  h1 {
    margin: 0;
    font-size: 24px;
    line-height: 28px;
    font-weight: 600;
  }
  h2 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--dim);
  }
  p {
    margin: 0;
    font-size: 15px;
    line-height: 20px;
  }
  .dim {
    color: var(--dim);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .tile {
    background: var(--panel);
    border-radius: 14px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .big {
    display: flex;
    align-items: baseline;
    gap: 4px;
    font-size: 32px;
    line-height: 34px;
    font-weight: 600;
    min-height: 34px;
  }
  .unit {
    font-size: 14px;
    font-weight: 400;
  }
  .small {
    font-size: 14px;
  }
  .textbtn {
    font: inherit;
    font-size: 14px;
    min-height: 44px;
    background: transparent;
    border: 0;
    padding: 0;
    text-align: left;
    color: var(--text);
    text-decoration: underline;
    cursor: pointer;
  }
  .track {
    height: 34px;
    display: flex;
    align-items: center;
  }
  .track {
    position: relative;
  }
  .track::before {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    height: 10px;
    border-radius: 5px;
    background: #2c2c28;
  }
  .fill {
    position: relative;
    height: 10px;
    border-radius: 5px;
    background: #ff5a1f;
  }
  .action {
    color: #ff5a1f;
    font-weight: 600;
  }
  .ears {
    display: flex;
    flex-direction: column;
    gap: 4px;
    border-top: 1px solid #2c2c28;
    padding-top: 14px;
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-top: 1px solid #2c2c28;
    padding-top: 14px;
  }
  .group-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }
  .group-title {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
    color: var(--text);
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    min-height: 44px;
    font-size: 16px;
  }
  .status {
    font-weight: 600;
  }
  .moments {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .moment-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
  }
  .moment {
    min-height: 44px;
    border-radius: 10px;
    border: 1.5px solid #3d3d37;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 14px;
    padding: 0 4px;
    cursor: pointer;
  }
  .moment[aria-pressed="true"] {
    background: var(--text);
    border-color: var(--text);
    color: var(--bg, #0e0e0c);
  }
  .meter-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 0 0 6px;
    width: 100%;
    background: transparent;
    border: 0;
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .fixes {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .fix {
    border: 1.5px solid #3d3d37;
    border-radius: 14px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .fix.active {
    border-color: #ff5a1f;
  }
  .fix.waiting {
    opacity: 0.55;
  }
  .fix-body {
    display: grid;
    grid-template-columns: 30px minmax(0, 1fr);
    gap: 4px;
  }
  .mark {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 1.5px solid var(--text);
    box-sizing: border-box;
    font-size: 13px;
    font-weight: 600;
    display: grid;
    place-items: center;
  }
  .fix-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .fix-title {
    font-size: 16px;
    line-height: 21px;
    font-weight: 600;
  }
  .fix-how {
    font-size: 15px;
    line-height: 20px;
  }
  .fix-where {
    font-size: 15px;
    line-height: 20px;
  }
  .fix-actions {
    display: flex;
    gap: 8px;
    padding-left: 34px;
  }
  .done,
  .where {
    min-height: 44px;
    border-radius: 10px;
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
  .done {
    padding: 0 16px;
    border: 0;
    background: var(--text);
    color: #0e0e0c;
    font-weight: 600;
  }
  .where {
    padding: 0 14px;
    border: 1.5px solid #4a4a44;
    background: transparent;
    color: var(--text);
  }
  .fix-status {
    padding-left: 34px;
    font-size: 15px;
    font-weight: 600;
  }
  .fix-status.good {
    color: #6fd08c;
  }
  .fix-status.bad {
    color: #ff5a1f;
  }
  .bar-track {
    position: relative;
    height: 8px;
    background: #2c2c28;
    border-radius: 4px;
  }
  .bar-zone {
    position: absolute;
    top: -3px;
    bottom: -3px;
    background: #3d3d37;
    border-radius: 3px;
  }
  .bar-level {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    background: var(--text);
    border-radius: 4px;
  }
  .bar-level.off {
    background: #ff5a1f;
  }
  .zones {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    font-size: 13px;
    color: var(--dim);
    text-align: center;
  }
  .word {
    font-size: 18px;
    font-weight: 600;
  }
</style>
