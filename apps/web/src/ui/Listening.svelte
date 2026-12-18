<script lang="ts">
  /**
   * The living indicator: Etí is listening. A row of thin bars that rise and fall with the room's
   * real level when there is one (`bars` holds 0 to 1 values), and breathe slowly when there is not,
   * so it is calm and never distracting. It is the one moving thing on a quiet Live screen. Bars move
   * by scale only. Paused (not listening) it holds still and says so.
   */
  // `count` sets how many bars: 20 as the centre of a screen, a handful as a small sign beside a title.
  let { bars = null, active = true, word = "Listening", count = 20 }: { bars?: readonly number[] | null; active?: boolean; word?: string; count?: number } = $props();
  const COUNT = $derived(Math.max(3, Math.round(count)));
  const heights = $derived(Array.from({ length: COUNT }, (_, i) => {
    if (!bars || bars.length === 0) return 0.28;
    const v = bars[Math.min(bars.length - 1, Math.floor((i / COUNT) * bars.length))] ?? 0;
    return Math.min(1, Math.max(0.12, v));
  }));
</script>

<div class="li" class:idle={!bars} class:paused={!active} role="img" aria-label={active ? "Etí is listening" : "Etí is not listening"}>
  <span class="bars" aria-hidden="true">
    {#each heights as h, i (i)}
      <span class="b" style="transform: scaleY({h}); animation-delay: {(i % 7) * 0.18}s"></span>
    {/each}
  </span>
  <span class="t-small word">{word}</span>
</div>

<style>
  .li {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: 44px;
  }
  .bars {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 3px;
    height: 32px;
  }
  .b {
    flex: 1;
    height: 32px;
    border-radius: 2px;
    /* Green while the phone hears the room: colour here means "listening, all well". */
    background: var(--good);
    transform-origin: center;
    transition: transform 0.28s var(--ease-out);
  }
  .idle .b {
    background: var(--dim);
    animation: breathe 3.6s ease-in-out infinite;
  }
  .paused .b {
    background: var(--faint);
    animation: none;
  }
  .word {
    font-weight: 500;
    color: var(--dim);
  }
  @keyframes breathe {
    0%,
    100% {
      transform: scaleY(0.22);
    }
    50% {
      transform: scaleY(0.5);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .idle .b {
      animation: none;
    }
    .b {
      transition-duration: 0.15s;
    }
  }
</style>
