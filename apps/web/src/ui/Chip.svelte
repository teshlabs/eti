<script lang="ts">
  import CountUp from "./CountUp.svelte";

  /**
   * A Setup chip. Off it is glass; on it is the accent with a count badge. Tapping is up to the screen:
   * `fixed` is the lit chip that is always there. It adds one, and past 8 goes back to 0 (see nextChipCount).
   */
  let { name, detail, count = 0, label, fixed = false, onclick }: { name: string; detail?: string; count?: number; label?: string; fixed?: boolean; onclick?: () => void } = $props();
  const on = $derived(count > 0);
</script>

{#if fixed}
  <!-- A choice that is always there, such as the main voice: lit, with no count and nothing to tap. -->
  <span class="cap chip on">{name}{#if detail}<span class="detail">{detail}</span>{/if}</span>
{:else}
<button class="cap chip" class:g={!on} class:on aria-label={label} {onclick}>
  {name}
  {#if detail}<span class="detail">{detail}</span>{/if}
  {#if on}{#key count}<span class="cap num badge"><CountUp value={count} /></span>{/key}{/if}
</button>
{/if}

<style>
  .chip {
    height: 44px;
    padding: 0 16px;
    color: var(--text);
    font: 600 14px Inter, "SF Pro Display", system-ui, sans-serif;
    letter-spacing: inherit;
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    align-self: flex-start;
  }
  .chip.on {
    border: 0;
    background: var(--acc);
    color: var(--accText);
    font-weight: 700;
    box-shadow: 0 3px 10px var(--lift-sm);
  }
  .detail {
    font-weight: 500;
    opacity: 0.75;
  }
  .badge {
    min-width: 22px;
    height: 22px;
    background: var(--accText);
    color: var(--acc);
    font-size: 12px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    animation: pop 0.2s var(--ease-out) both;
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
