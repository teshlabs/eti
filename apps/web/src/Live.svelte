<script lang="ts">
  import { loudnessForMoment, type AnalysisFrame, type InstrumentState, type MomentState } from "@eti/engine";
  import type { Moment } from "@eti/ml";
  import type { RecognitionStatus } from "./lib/recognition";
  import { MOMENT_BUTTONS, loudnessSentence, momentLabel } from "./lib/moments";
  import { liveRows } from "./lib/rows";
  import type { SetupRecord } from "./lib/setup";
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

  let {
    frame,
    offsetDb,
    setup,
    moment,
    instruments,
    recognition,
    onPickMoment,
    onAutoMoment,
    onStop,
    onCalibrate,
  }: {
    frame: AnalysisFrame | null;
    offsetDb: number | null;
    setup: SetupRecord;
    moment: MomentState | null;
    instruments: InstrumentState[] | null;
    recognition: RecognitionStatus | "off";
    onPickMoment: (m: Moment) => void;
    onAutoMoment: () => void;
    onStop: () => void;
    onCalibrate: () => void;
  } = $props();

  // Hearing dose builds up over the whole service, longer than the engine's one-hour
  // window, so it is summed here frame by frame.
  let dose = 0;
  let lastTime = 0;
  let shownDose = $state(0);

  $effect(() => {
    if (!frame) return;
    const dt = frame.timeSeconds - lastTime;
    lastTime = frame.timeSeconds;
    const spl = roomLevel(frame, offsetDb).splA;
    if (spl !== null && dt > 0 && dt < 2) {
      dose += doseFraction(spl, dt);
      shownDose = dose;
    }
  });

  const level = $derived(frame ? roomLevel(frame, offsetDb).splA : null);
  // Until recognition has a moment, the plain hearing-safety words apply; after that the words are about the moment.
  const word = $derived.by(() => {
    if (level === null) return null;
    if (moment?.moment) return loudnessSentence(loudnessForMoment(moment.moment, level), moment.moment);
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

<section class="stack">
  <div class="bar">
    <div class="state">
      <span class="dot" aria-hidden="true"></span>
      <span class="state-text">{frame ? listeningLabel(frame.timeSeconds) : "Listening"}</span>
    </div>
    <button class="pill" onclick={onStop}>End service</button>
  </div>

  <div class="chips">
    <span class="chip">Offline: meters still work</span>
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
      {#each MOMENT_BUTTONS as b (b.id)}
        <button type="button" class="moment" aria-pressed={moment?.moment === b.id} onclick={() => onPickMoment(b.id)}>{b.label}</button>
      {/each}
    </div>
    {#if moment?.status === "manual"}
      <button type="button" class="textbtn" onclick={onAutoMoment}>
        Go back to automatic{moment.automatic ? ` (Etí hears ${momentLabel(moment.automatic).toLowerCase()})` : ""}
      </button>
    {/if}
  </section>

  <section class="verdict" aria-live="polite">
    <h1>{verdict}</h1>
    {#if verdictNote}<p class="dim">{verdictNote}</p>{/if}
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
        <div class="meter-row">
          <div class="row">
            <span>{row.name}</span>
            <span class="status" class:action={row.state === "Too quiet" || row.state === "Too loud"}>{row.state}</span>
          </div>
          {#if row.bar}
            <div class="bar-track" aria-hidden="true">
              <div class="bar-zone" style:left="{row.bar.zoneLeft}%" style:width="{row.bar.zoneWidth}%"></div>
              <div class="bar-level" class:off={row.state === "Too quiet" || row.state === "Too loud"} style:width="{row.bar.level}%"></div>
            </div>
          {:else if row.note}
            <span class="small dim">{row.note}</span>
          {/if}
        </div>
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
    padding-bottom: 6px;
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
