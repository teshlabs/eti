<script lang="ts">
  import Icon from "./Icon.svelte";
  import WordSwap from "./WordSwap.svelte";
  /**
   * One judgement about the room: a label, a plain word ("Voice is buried"), and a strip showing where
   * the reading sits against its target zone. `off` means it needs attention: the word turns warning
   * and a mark sits before it, so it is not colour alone. `at` is 0 to 100, or null when nothing has
   * been measured yet, in which case there is no strip to mislead with a false position.
   * The marker moves with a transform only.
   */
  let { label, word, at, off = false, arrow, zoneLeft = 34, zoneWidth = 32 }: { label: string; word: string; at: number | null; off?: boolean; arrow?: "up" | "down"; zoneLeft?: number; zoneWidth?: number } = $props();
  const place = $derived(at === null ? 0 : Math.min(100, Math.max(0, at)));
</script>

<div class="rs" class:off>
  <span class="t-label dim">{label}</span>
  <span class="word">
    {#if off}<span class="flag"><Icon name="alert" size={18} label="Needs attention" /></span>{/if}
    <WordSwap text={word} attention={off} size={20} />
    {#if arrow}<span class="arrow"><Icon name={arrow} size={18} label={arrow === "up" ? "going up" : "going down"} /></span>{/if}
  </span>
  {#if at !== null}
    <span class="strip" role="img" aria-label="Reading {Math.round(place)} percent along the strip">
      <span class="zone" style="left: {zoneLeft}%; width: {zoneWidth}%"></span>
      <span class="rail k-ease" style="transform: translateX({place}%)"><span class="mark"></span></span>
    </span>
  {/if}
</div>

<style>
  /* A cell on a meter bridge: no box, a rule on top that thickens and turns to warning when it needs attention. */
  .rs {
    border-top: 1px solid var(--line);
    padding: var(--s3) 0 var(--s2);
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    min-width: 0;
  }
  .rs.off {
    border-top: 2px solid var(--warn);
    padding-top: calc(var(--s3) - 1px);
  }
  .word {
    display: flex;
    align-items: center;
    gap: var(--s1);
    min-height: 28px;
  }
  .flag {
    color: var(--warn);
    display: inline-flex;
  }
  .arrow {
    display: inline-flex;
    color: var(--dim);
  }
  .strip {
    position: relative;
    display: block;
    height: 8px;
    border-radius: 2px;
    background: var(--track);
    margin-top: var(--s1);
    /* The rail is as wide as the strip and slides along it, so its far end must never widen the page. */
    overflow-x: clip;
  }
  .zone {
    position: absolute;
    top: -3px;
    bottom: -3px;
    left: 34%;
    width: 32%;
    border-radius: 2px;
    border: 1px solid var(--faint);
  }
  .rail {
    position: absolute;
    top: -5px;
    left: 0;
    width: 100%;
    height: 18px;
    pointer-events: none;
    transition: transform 0.6s var(--ease-out);
  }
  .mark {
    position: absolute;
    top: 0;
    left: 0;
    width: 4px;
    height: 18px;
    margin-left: -2px;
    border-radius: 2px;
    background: var(--text);
    box-shadow: 0 0 0 2px var(--surface);
  }
  .off .mark {
    background: var(--warn);
  }
  @media (prefers-reduced-motion: reduce) {
    .rail {
      transition-duration: 0.15s;
    }
  }
</style>
