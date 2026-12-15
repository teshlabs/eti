<script lang="ts">
  import type { Snippet } from "svelte";

  /** The small tag on a card, such as "Do this now": an accSoft pill with an accent dot. */
  let { children }: { children: Snippet } = $props();
</script>

<span class="cap pill"><span class="dot"></span>{@render children()}</span>

<style>
  .pill {
    align-self: flex-start;
    height: 28px;
    padding: 0 12px;
    display: flex;
    align-items: center;
    gap: 7px;
    background: var(--accSoft);
    color: var(--acc);
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.02em;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--acc);
  }
</style>
