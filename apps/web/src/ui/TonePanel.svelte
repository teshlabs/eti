<script lang="ts">
  import Icon from "./Icon.svelte";
  import { toneBars, toneWord } from "../lib/meters";
  import type { ZoneReading } from "../lib/tone";

  /**
   * The room's tone against its target, at a glance: five zones from low to high, each a bar from the
   * target line, up for too much and down for too little, inside a band that counts as right. One word
   * says the worst of it. With nothing playing there is no target to judge, so the line lies flat.
   */
  let { zones, expanded = false, onpress }: { zones: readonly ZoneReading[] | null; expanded?: boolean; onpress?: () => void } = $props();
  const bars = $derived(zones ? toneBars(zones) : []);
  const word = $derived(zones ? toneWord(zones) : "Waits for music");
</script>

<button type="button" class="panel tone" class:idle={zones === null} aria-expanded={expanded} disabled={zones === null} onclick={() => onpress?.()}>
  <span class="top">
    <span class="title t-label"><Icon name="tone" size={16} />Tone</span>
    <span class="word" class:off={bars.some((b) => b.off)}>{word}</span>
  </span>
  <span class="graph" role="img" aria-label={zones ? zones.map((z) => `${z.name} ${z.deviationDb >= 0 ? "+" : ""}${z.deviationDb.toFixed(0)} dB`).join(", ") : "Nothing to judge yet"}>
    <span class="ok"></span>
    <span class="target"></span>
    {#each bars as b (b.name)}
      <span class="col">
        <span class="bar" class:off={b.off} class:down={b.reach < 0} style="transform: scaleY({Math.abs(b.reach)})"></span>
      </span>
    {/each}
  </span>
  <span class="names" aria-hidden="true">
    {#if zones}{#each bars as b (b.name)}<span>{b.name}</span>{/each}{:else}<span>Low</span><span>High</span>{/if}
  </span>
</button>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
    padding: 14px 16px 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--surface);
    color: var(--text);
    text-align: left;
    font: inherit;
    cursor: pointer;
  }
  .panel:disabled {
    cursor: default;
  }
  .panel[aria-expanded="true"] {
    border-color: color-mix(in srgb, var(--text) 40%, transparent);
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    min-height: 24px;
  }
  .title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .word {
    font-size: 17px;
    line-height: 24px;
    font-weight: 600;
    text-align: right;
  }
  .word.off {
    color: var(--warn);
  }
  .idle .word {
    color: var(--dim);
    font-weight: 500;
    font-size: 14px;
  }
  /* 48 px tall: the middle line is the target, the soft band either side is "right" (4 dB of 12). */
  .graph {
    position: relative;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 10px;
    height: 48px;
  }
  .ok {
    position: absolute;
    left: 0;
    right: 0;
    top: calc(50% - 8px);
    height: 16px;
    border-radius: 3px;
    background: var(--goodSoft);
  }
  .target {
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    border-top: 1px dashed var(--faint);
  }
  .idle .ok {
    display: none;
  }
  .col {
    position: relative;
  }
  .bar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 50%;
    height: 50%;
    border-radius: 3px 3px 1px 1px;
    background: var(--text);
    transform-origin: bottom;
    transition: transform 0.3s var(--ease-out);
  }
  .bar.down {
    bottom: auto;
    top: 50%;
    border-radius: 1px 1px 3px 3px;
    transform-origin: top;
  }
  .bar.off {
    background: var(--warn);
  }
  .names {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 10px;
    font-size: 12px;
    line-height: 16px;
    color: var(--dim);
    text-align: center;
  }
  .idle .names {
    display: flex;
    justify-content: space-between;
  }
  @media (prefers-reduced-motion: reduce) {
    .bar {
      transition: none;
    }
  }
</style>
