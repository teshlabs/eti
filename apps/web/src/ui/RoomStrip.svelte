<script lang="ts">
  import Icon from "./Icon.svelte";
  import WordSwap from "./WordSwap.svelte";
  /**
   * One judgement about the room: a label, a plain word ("Voice is buried"), and a meter showing where
   * the reading sits against its target zone. `off` means it needs attention: the word turns to the
   * watch colour and a mark sits before it, so it is not colour alone. `at` is 0 to 100, or null when
   * nothing has been measured yet, in which case there is no meter to mislead with a false position.
   * `action` means the word is a step to take rather than a reading (the phone is not calibrated yet):
   * it gets a chevron so it reads as something to press. The marker moves with a transform only.
   */
  let {
    label,
    word,
    at,
    off = false,
    arrow,
    action = false,
    zoneLeft = 34,
    zoneWidth = 32,
  }: { label: string; word: string; at: number | null; off?: boolean; arrow?: "up" | "down"; action?: boolean; zoneLeft?: number; zoneWidth?: number } = $props();
  const place = $derived(at === null ? 0 : Math.min(100, Math.max(0, at)));
</script>

<div class="rs" class:off class:action>
  <span class="label">{label}</span>
  <span class="word">
    {#if off}<span class="flag"><Icon name="alert" size={18} label="Needs attention" /></span>{/if}
    <WordSwap text={word} attention={off} size={18} />
    {#if arrow}<span class="arrow"><Icon name={arrow} size={18} label={arrow === "up" ? "going up" : "going down"} /></span>{/if}
    {#if action}<span class="go"><Icon name="chevron" size={18} /></span>{/if}
  </span>
  {#if at !== null}
    <span class="strip" role="img" aria-label="Reading {Math.round(place)} percent along the meter">
      <span class="zone" style="left: {zoneLeft}%; width: {zoneWidth}%"></span>
      <span class="rail k-ease" style="transform: translateX({place}%)"><span class="mark"></span></span>
    </span>
  {/if}
</div>

<style>
  /* A small meter: the label quiet, the word the thing you read, then a rounded track with the target
     zone as a soft band and the reading as a tick. The box around it belongs to whoever places it. */
  .rs {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .label {
    font-size: 13px;
    line-height: 18px;
    font-weight: 500;
    color: var(--dim);
  }
  .word {
    display: flex;
    align-items: center;
    gap: var(--s1);
    min-height: 26px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .flag {
    color: var(--warn);
    display: inline-flex;
  }
  .arrow,
  .go {
    display: inline-flex;
    color: var(--dim);
  }
  .go {
    margin-left: auto;
  }
  .strip {
    position: relative;
    display: block;
    height: 6px;
    border-radius: 3px;
    background: var(--track);
    margin-top: 6px;
    /* The rail is as wide as the strip and slides along it, so its far end must never widen the page. */
    overflow-x: clip;
  }
  .zone {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 34%;
    width: 32%;
    border-radius: 3px;
    background: var(--goodSoft);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--good) 45%, transparent);
  }
  .off .zone {
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--faint);
  }
  .rail {
    position: absolute;
    top: -5px;
    left: 0;
    width: 100%;
    height: 16px;
    pointer-events: none;
    transition: transform 0.6s var(--ease-out);
  }
  .mark {
    position: absolute;
    top: 0;
    left: 0;
    width: 4px;
    height: 16px;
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
