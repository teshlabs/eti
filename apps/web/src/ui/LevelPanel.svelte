<script lang="ts">
  import Icon from "./Icon.svelte";
  import { LOUD_AT_DB, TOO_LOUD_AT_DB, dbToFill, levelFill, nextPeak, safetyZone } from "../lib/meters";

  /**
   * How loud the room is, read like a console meter: the level in dB(A) as the big number, a bar that
   * moves with the room against the two hearing-safety lines (85 and 95 dB(A)), a peak that holds and
   * falls back, and the day's hearing dose in words. Uncalibrated the phone cannot say dB(A), so the bar
   * still moves with the phone's own level but carries no safety colour, and the number's place is the
   * one way in to calibrating. The whole panel is one button: it opens the detail, or calibrates.
   */
  let {
    splA,
    aDbfs,
    verdict = null,
    exposure = null,
    expanded = false,
    onpress,
  }: {
    splA: number | null;
    aDbfs: number | null;
    /** The moment's own judgement ("Right", "Too loud"), or null with nothing playing. */
    verdict?: string | null;
    /** The day's hearing dose in words, when calibrated. */
    exposure?: string | null;
    expanded?: boolean;
    onpress: () => void;
  } = $props();

  const calibrated = $derived(splA !== null);
  const fill = $derived(levelFill(splA, aDbfs));
  const zone = $derived(splA === null ? null : safetyZone(splA));
  // The peak is a small memory of the last few seconds, kept here because only the drawing needs it.
  let peak = $state(0);
  let lastAt = 0;
  $effect(() => {
    const now = typeof performance === "undefined" ? 0 : performance.now();
    peak = nextPeak(peak, fill, lastAt === 0 ? 0 : (now - lastAt) / 1000);
    lastAt = now;
  });
  const loudLine = dbToFill(LOUD_AT_DB);
  const dangerLine = dbToFill(TOO_LOUD_AT_DB);
</script>

<button type="button" class="panel level" class:cal={calibrated} aria-expanded={calibrated ? expanded : undefined} onclick={onpress}>
  <span class="top">
    <span class="title t-label"><Icon name="level" size={16} />Room level</span>
    {#if exposure}<span class="dose">{exposure}</span>{/if}
  </span>
  <span class="read">
    {#if calibrated}
      <span class="big"><span class="n">{Math.round(splA ?? 0)}</span><span class="unit">dB(A)</span></span>
      {#if verdict}<span class="verdict" data-zone={zone}>{verdict}</span>{/if}
    {:else}
      <span class="cal-word">Calibrate the phone<Icon name="chevron" size={18} /></span>
    {/if}
  </span>
  <span class="meter" role="meter" aria-label={calibrated ? `${Math.round(splA ?? 0)} dB(A)` : "The phone's own level, not calibrated"} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(fill * 100)}>
    {#if calibrated}
      <span class="band warm" style="left: {loudLine * 100}%; width: {(dangerLine - loudLine) * 100}%"></span>
      <span class="band hot" style="left: {dangerLine * 100}%; width: {(1 - dangerLine) * 100}%"></span>
    {/if}
    <span class="fill" data-zone={zone} style="transform: scaleX({fill})"></span>
    <span class="peak" style="transform: translateX({peak * 100}%)"><span class="tick"></span></span>
    {#if calibrated}<span class="line" style="left: {loudLine * 100}%"></span><span class="line" style="left: {dangerLine * 100}%"></span>{/if}
  </span>
</button>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
    padding: 12px 16px 14px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--surface);
    color: var(--text);
    text-align: left;
    font: inherit;
    cursor: pointer;
  }
  .panel[aria-expanded="true"] {
    border-color: color-mix(in srgb, var(--text) 40%, transparent);
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    min-height: 20px;
  }
  .title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .dose {
    font-size: 14px;
    line-height: 20px;
    color: var(--dim);
    text-align: right;
  }
  .read {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--s3);
    min-height: 34px;
  }
  .big {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
  }
  .n {
    font-family: var(--mono);
    font-size: 30px;
    line-height: 34px;
    font-weight: 500;
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;
  }
  .unit {
    font-family: var(--mono);
    font-size: 14px;
    color: var(--dim);
  }
  .verdict {
    font-size: 17px;
    line-height: 24px;
    font-weight: 600;
  }
  .verdict[data-zone="loud"] {
    color: var(--warn);
  }
  .verdict[data-zone="danger"] {
    color: var(--danger);
  }
  .cal-word {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-size: 17px;
    line-height: 24px;
    font-weight: 600;
    align-self: center;
  }
  /* The meter: a rounded track, the two safety zones as faint bands, the level as a bar that grows from
     the left (transform only, so it stays smooth at 60 fps), and the held peak as a thin tick. */
  .meter {
    position: relative;
    display: block;
    height: 12px;
    border-radius: 6px;
    background: var(--track);
    overflow: hidden;
  }
  .band {
    position: absolute;
    top: 0;
    bottom: 0;
  }
  .band.warm {
    background: var(--warnSoft);
  }
  .band.hot {
    background: var(--dangerSoft);
  }
  .fill {
    position: absolute;
    inset: 0;
    background: var(--dim);
    transform-origin: left;
    transition: transform 0.14s linear;
  }
  .fill[data-zone="safe"] {
    background: var(--good);
  }
  .fill[data-zone="loud"] {
    background: var(--warn);
  }
  .fill[data-zone="danger"] {
    background: var(--danger);
  }
  /* A full-width rail that slides, so the tick's place is a transform of a known width. */
  .peak {
    position: absolute;
    inset: 0;
    transition: transform 0.14s linear;
  }
  .tick {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -2px;
    width: 2px;
    background: var(--text);
  }
  .line {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--base);
  }
  @media (prefers-reduced-motion: reduce) {
    .fill,
    .peak {
      transition: none;
    }
  }
</style>
