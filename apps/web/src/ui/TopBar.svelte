<script lang="ts">
  import type { Snippet } from "svelte";
  import IconButton from "./IconButton.svelte";
  /** The top of a screen: back on the left when there is somewhere to go back to, the title, and one action on the right. */
  let { title, onback, backLabel = "Back", right }: { title?: string; onback?: () => void; backLabel?: string; right?: Snippet } = $props();
</script>

<header class="bar">
  <div class="side">{#if onback}<IconButton icon="back" label={backLabel} onclick={onback} />{/if}</div>
  {#if title}<h1 class="t-small title">{title}</h1>{/if}
  <div class="side end">{#if right}{@render right()}{/if}</div>
</header>

<style>
  .bar {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    min-height: 56px;
  }
  .side {
    display: flex;
    align-items: center;
    margin-left: -10px;
  }
  .end {
    justify-content: flex-end;
    margin-left: 0;
    margin-right: -10px;
  }
  .title {
    font-weight: 600;
    text-align: center;
  }
</style>
