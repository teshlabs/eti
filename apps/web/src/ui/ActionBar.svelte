<script lang="ts">
  import type { Snippet } from "svelte";
  /**
   * The bar at the foot of a step-by-step screen: the one primary action, with a quiet one beside it.
   * Docked to the bottom edge across the width, clear of the home bar, so the thumb finds it.
   */
  let { children }: { children: Snippet } = $props();
</script>

<div class="ab"><div class="in">{@render children()}</div></div>

<style>
  .ab {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
    background: var(--surface);
    border-top: 1px solid var(--line);
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
  .in {
    max-width: var(--column);
    margin: 0 auto;
    padding: var(--s3) var(--margin);
    display: flex;
    gap: var(--s3);
    align-items: center;
  }
  /* The main action keeps its words on one line; a quieter neighbour gives way first. */
  .in :global(.btn.primary) {
    flex: 1 1 auto;
    white-space: nowrap;
  }
  .in :global(.btn:not(.primary)) {
    flex: 0 1 auto;
    min-width: 0;
    white-space: normal;
    line-height: 18px;
    text-align: center;
  }
</style>
