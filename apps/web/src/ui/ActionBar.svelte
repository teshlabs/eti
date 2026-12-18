<script lang="ts">
  import type { Snippet } from "svelte";
  /**
   * The bar at the foot of a step-by-step screen: the one primary action, with a quiet one beside it.
   * Docked to the bottom edge across the width, clear of the home bar, so the thumb finds it.
   */
  let { children }: { children: Snippet } = $props();
</script>

<!-- The bar is fixed, so it takes no room in the page. This empty block takes the same room in the flow,
     so the last thing on a long screen can scroll up clear of the bar instead of hiding under it. -->
<div class="ab-space" aria-hidden="true"></div>
<div class="ab"><div class="in">{@render children()}</div></div>

<style>
  /* Matches the bar: 12 px above and below a 48 px button, plus its 1 px top line and the home bar. */
  .ab-space {
    flex: none;
    height: calc(var(--s3) * 2 + 48px + 1px + env(safe-area-inset-bottom, 0px));
  }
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
  /* Both labels stay on one line: the quiet action takes only its own width with tight padding, and the
     main action takes the rest. A label broken over two lines ("Start / over") reads as two buttons. */
  .in :global(.btn.primary) {
    flex: 1 1 auto;
    min-width: 0;
    white-space: nowrap;
  }
  .in :global(.btn:not(.primary)) {
    flex: none;
    white-space: nowrap;
    padding: 0 var(--s4);
  }
</style>
