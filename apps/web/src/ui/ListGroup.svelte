<script lang="ts">
  import type { Snippet } from "svelte";
  /** Rows in one panel, separated by hairlines. Rows are never wrapped in another panel. */
  let { label, children }: { label?: string; children: Snippet } = $props();
</script>

<div class="group" role="list" aria-label={label}>{@render children()}</div>

<style>
  .group {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--lift);
    overflow: hidden;
  }
  .group :global(.li + .li) {
    border-top: 1px solid var(--line);
  }
</style>
