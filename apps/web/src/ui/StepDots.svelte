<script lang="ts">
  /** Three round bars, the current step in the accent. */
  let { step, total = 3 }: { step: number; total?: number } = $props();
</script>

<div class="dots" role="img" aria-label="Step {step} of {total}">
  {#each Array.from({ length: total }, (_, i) => i + 1) as n (n)}
    <span class="cap bar" class:now={n === step}></span>
  {/each}
</div>

<style>
  .dots {
    display: flex;
    gap: 6px;
  }
  .bar {
    width: 28px;
    height: 5px;
    background: var(--track);
  }
  .bar.now {
    background: var(--acc);
  }
</style>
