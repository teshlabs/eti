<script lang="ts">
  import type { AnalysisFrame } from "@eti/engine";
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

  let {
    frame,
    offsetDb,
    onStop,
    onCalibrate,
  }: { frame: AnalysisFrame | null; offsetDb: number | null; onStop: () => void; onCalibrate: () => void } = $props();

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
  const word = $derived(level === null ? null : loudnessWord(level));
  const feedback = $derived(frame ? feedbackView(frame.feedback) : null);
  const note = $derived(frame ? guardNote(frame.guard) : null);
  const confidence = $derived(frame ? confidenceWord(frame.guard.confidence) : null);

  const verdict = $derived.by(() => {
    if (!frame) return "Starting to listen";
    if (feedback?.needsAction) return "Feedback is ringing";
    if (note) return "Etí is not sure right now";
    if (word === null) return offsetDb === null ? "Listening to the room" : "Waiting for sound";
    return word === "Too loud" ? "The room is too loud" : word === "Loud" ? "The room is loud" : "The room sounds fine";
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
  </div>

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
  .word {
    font-size: 18px;
    font-weight: 600;
  }
</style>
