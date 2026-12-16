<script lang="ts">
  /** Where you are in a few steps: short bars, the current one and the ones done in the text colour, with the words for a screen reader. */
  let { step, total = 3 }: { step: number; total?: number } = $props();
</script>

<div class="steps" role="img" aria-label="Step {step} of {total}">
  {#each Array.from({ length: total }, (_, i) => i + 1) as n (n)}
    <span class="bar" class:done={n <= step}></span>
  {/each}
</div>

<style>
  .steps {
    display: flex;
    gap: var(--s1);
  }
  .bar {
    flex: 1;
    max-width: 40px;
    height: 4px;
    border-radius: 2px;
    background: var(--track);
  }
  .bar.done {
    background: var(--text);
  }
</style>
