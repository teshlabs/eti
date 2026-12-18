<script lang="ts">
  import Icon from "./Icon.svelte";
  import { freqPosition } from "../lib/meters";

  /**
   * The feedback watch as a small instrument: a word for the state, and a pitch axis from 100 Hz to
   * 10 kHz with a mark where a tone is building or ringing, so the place it rings is seen before it is
   * read. While calm, a thin line sweeps the axis to show the watch is running; it stops when motion is
   * reduced, when the page is hidden, and when the phone is saving battery.
   */
  let { status, hz = null }: { status: "clear" | "watching" | "ringing"; hz?: number | null } = $props();

  const word = $derived(status === "ringing" ? "Ringing" : status === "watching" ? "Building" : "Calm");
  const at = $derived(hz === null ? null : freqPosition(hz));
  const hzText = $derived(hz === null ? "" : hz >= 1000 ? `${(hz / 1000).toFixed(1).replace(/\.0$/, "")} kHz` : `${Math.round(hz)} Hz`);
  // Where the axis's three reference ticks sit: the low mids, the middle of the voice, and the top of it.
  const TICKS = [
    { hz: 250, label: "250" },
    { hz: 1000, label: "1k" },
    { hz: 4000, label: "4k" },
  ];
</script>

<div class="panel fb" data-status={status} aria-live="polite">
  <span class="title t-label"><Icon name="feedback" size={16} />Feedback</span>
  <span class="read">
    <span class="word"><span class="dot" aria-hidden="true"></span>{word}</span>
    {#if hzText && status !== "clear"}<span class="hz">{hzText}</span>{/if}
  </span>
  <span class="axis" role="img" aria-label={at === null ? "No tone building between 100 Hz and 10 kHz" : `A tone at ${hzText}`}>
    {#if at === null}<span class="sweep"></span>{/if}
    {#each TICKS as t (t.hz)}<span class="tk" style="left: {freqPosition(t.hz) * 100}%"></span>{/each}
    {#if at !== null}<span class="rail" style="transform: translateX({at * 100}%)"><span class="mark"></span></span>{/if}
  </span>
  <span class="scale" aria-hidden="true">
    {#each TICKS as t (t.hz)}<span style="left: {freqPosition(t.hz) * 100}%">{t.label}</span>{/each}
  </span>
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 14px 16px 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--surface);
  }
  .title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 20px;
  }
  .read {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--s2);
    min-height: 26px;
  }
  .word {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 20px;
    line-height: 26px;
    font-weight: 600;
    letter-spacing: -0.015em;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--good);
  }
  [data-status="watching"] .dot {
    background: var(--warn);
  }
  [data-status="ringing"] .dot {
    background: var(--danger);
  }
  [data-status="watching"] .word {
    color: var(--warn);
  }
  [data-status="ringing"] .word {
    color: var(--danger);
  }
  .hz {
    font-family: var(--mono);
    font-size: 14px;
    line-height: 20px;
    font-weight: 500;
  }
  .axis {
    position: relative;
    display: block;
    height: 22px;
    margin-top: 2px;
    border-bottom: 1px solid var(--line);
    overflow: hidden;
  }
  .tk {
    position: absolute;
    bottom: 0;
    width: 1px;
    height: 8px;
    background: var(--line);
  }
  .rail {
    position: absolute;
    inset: 0;
    transition: transform 0.3s var(--ease-out);
  }
  .mark {
    position: absolute;
    left: -3px;
    bottom: 0;
    width: 6px;
    height: 20px;
    border-radius: 3px 3px 0 0;
    background: var(--warn);
  }
  [data-status="ringing"] .mark {
    background: var(--danger);
    animation: throb 0.8s ease-in-out infinite alternate;
  }
  /* The calm sweep: a thin green line scanning the axis every few seconds, like a radar, a sign the watch
     is on. The rail spans the axis so the line's travel is a share of the axis width, not of its own. */
  .sweep {
    position: absolute;
    inset: 0;
    animation: sweep 3.6s linear infinite;
  }
  .sweep::after {
    content: "";
    position: absolute;
    top: 4px;
    bottom: 0;
    left: 0;
    width: 2px;
    border-radius: 1px;
    background: var(--good);
    opacity: 0.6;
  }
  @keyframes sweep {
    from {
      transform: translateX(-2%);
    }
    to {
      transform: translateX(102%);
    }
  }
  @keyframes throb {
    from {
      opacity: 1;
    }
    to {
      opacity: 0.45;
    }
  }
  .scale {
    position: relative;
    display: block;
    height: 16px;
    font-family: var(--mono);
    font-size: 12px;
    line-height: 16px;
    color: var(--dim);
  }
  .scale span {
    position: absolute;
    transform: translateX(-50%);
  }
  :global([data-hidden]) .sweep,
  :global(.saving) .sweep,
  :global([data-hidden]) .mark {
    animation: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .sweep {
      display: none;
    }
    .mark,
    .rail {
      animation: none;
      transition: none;
    }
  }
</style>
