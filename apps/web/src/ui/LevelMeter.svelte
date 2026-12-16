<script lang="ts">
  /**
   * A level meter in the manner of mixer hardware: a row of segments that light up to the level. It is
   * an instrument, not a decoration, so it is only shown where a real level exists. `level` is 0 to 1.
   * The top segments are warning and danger zones, each also a different height, so the zones read
   * without colour. Segments change by opacity only.
   */
  let { level, segments = 16, label = "Level" }: { level: number; segments?: number; label?: string } = $props();
  const lit = $derived(Math.round(Math.min(1, Math.max(0, level)) * segments));
  const zone = (i: number): "ok" | "hot" | "peak" => (i >= segments - 2 ? "peak" : i >= Math.floor(segments * 0.7) ? "hot" : "ok");
</script>

<div class="meter" role="meter" aria-label={label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(level * 100)}>
  {#each Array.from({ length: segments }, (_, i) => i) as i (i)}
    <span class="seg {zone(i)}" class:on={i < lit}></span>
  {/each}
</div>

<style>
  .meter {
    display: flex;
    align-items: flex-end;
    gap: 3px;
    height: 24px;
  }
  .seg {
    flex: 1;
    height: 16px;
    border-radius: 2px;
    background: var(--track);
    transition: background-color 0.12s linear;
  }
  .seg.hot {
    height: 20px;
  }
  .seg.peak {
    height: 24px;
  }
  .seg.on {
    background: var(--good);
  }
  .seg.on.hot {
    background: var(--warn);
  }
  .seg.on.peak {
    background: var(--danger);
  }
  @media (prefers-reduced-motion: reduce) {
    .seg {
      transition: none;
    }
  }
</style>
