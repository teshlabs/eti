<script lang="ts">
  import Meter from "./Meter.svelte";
  import WordSwap from "./WordSwap.svelte";

  /**
   * A reading: label, word, meter. `compact` is the smaller tile used under a fix card (17 px word, glowing dot).
   * `off` is the attention rule. `arrow` shows which way the reading is heading.
   */
  let {
    label,
    word,
    at,
    off = false,
    arrow,
    compact = false,
    flat = false,
  }: { label: string; word: string; at: number | null; off?: boolean; arrow?: "up" | "down"; compact?: boolean; flat?: boolean } = $props();
</script>

<div class="g tile" class:compact class:flat>
  <span class="k-label">{label}</span>
  <span class="row">
    <WordSwap text={word} attention={off} size={compact ? 17 : 19} />
    {#if arrow}
      <svg width="16" height="16" viewBox="0 0 24 24" aria-label={arrow === "up" ? "going up" : "going down"} role="img">
        <path d={arrow === "up" ? "M12 19V5M6 11l6-6 6 6" : "M12 5v14M6 13l6 6 6-6"} fill="none" stroke="var(--acc)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    {/if}
  </span>
  <!-- Null means nothing was measured for this reading yet: no meter to mislead with a false position. -->
  {#if at !== null}<Meter {at} glow={compact} />{/if}
</div>

<style>
  .tile {
    border-radius: 24px;
    padding: 14px 14px 15px;
    display: flex;
    flex-direction: column;
    gap: 9px;
  }
  .tile.compact {
    padding: 13px 14px 14px;
    gap: 8px;
  }
  .k-label {
    font-size: 12px;
    font-weight: 500;
    color: var(--dim);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 5px;
  }
</style>
