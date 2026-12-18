<script lang="ts">
  import { tick } from "../lib/haptics";
  import CountUp from "./CountUp.svelte";
  /**
   * A chip you choose, or count with. Off it is an outline; on it is filled with the text colour (the accent is kept for "act now"). With a count (the
   * Setup inputs) a tap adds one and `onminus` is the precise way back. `fixed` is a lit chip that is
   * always there (the main voice): nothing to tap. A chip that is on also shows a tick shape, so it
   * never depends on colour alone.
   */
  let { name, detail, count = 0, selected, label, fixed = false, onclick, onminus }: { name: string; detail?: string; count?: number; selected?: boolean; label?: string; fixed?: boolean; onclick?: () => void; onminus?: () => void } = $props();
  const on = $derived(selected ?? count > 0);
</script>

{#if fixed}
  <span class="chip on">{name}{#if detail}<span class="detail">{detail}</span>{/if}</span>
{:else}
  <span class="group">
    <button type="button" class="chip" class:on aria-label={label} aria-pressed={selected !== undefined ? selected : undefined} onclick={() => { tick(); onclick?.(); }}>
      {name}
      {#if detail}<span class="detail">{detail}</span>{/if}
      {#if count > 0}{#key count}<span class="badge num"><CountUp value={count} /></span>{/key}{/if}
    </button>
    {#if count > 0 && onminus}
      <button type="button" class="minus" onclick={() => { tick(); onminus?.(); }} aria-label="One fewer {name}">&minus;</button>
    {/if}
  </span>
{/if}

<style>
  .group {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
  }
  .chip {
    min-height: 44px;
    min-width: 44px;
    padding: 0 var(--s4);
    border-radius: var(--r-pill);
    border: 1.5px solid color-mix(in srgb, var(--text) 24%, transparent);
    background: transparent;
    color: var(--text);
    font-size: 15px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    cursor: pointer;
  }
  .chip.on {
    background: var(--text);
    border-color: var(--text);
    color: var(--base);
  }
  .detail {
    font-weight: 400;
    opacity: 0.8;
  }
  .badge {
    min-width: 22px;
    height: 22px;
    border-radius: 11px;
    background: var(--base);
    color: var(--text);
    font-size: 12px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    animation: pop 0.2s var(--ease-out) both;
  }
  .minus {
    flex: none;
    width: 44px;
    height: 44px;
    border: 1.5px solid color-mix(in srgb, var(--text) 24%, transparent);
    border-radius: var(--r-pill);
    background: transparent;
    color: var(--text);
    font-size: 20px;
    cursor: pointer;
  }
  @keyframes pop {
    from {
      transform: scale(0.6);
    }
    to {
      transform: scale(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .badge {
      animation: none;
    }
  }
</style>
