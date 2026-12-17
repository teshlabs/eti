<script lang="ts">
  import type { Snippet } from "svelte";
  /** A small caps label over a group, with an optional word on the right. */
  let { title, action }: { title: string; action?: Snippet } = $props();
</script>

<div class="sh">
  <h2 class="t-label dim">{title}</h2>
  {#if action}{@render action()}{/if}
</div>

<style>
  .sh {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 24px;
    padding: 0 2px;
  }
</style>
