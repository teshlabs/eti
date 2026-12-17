<script lang="ts">
  import { wordIn, wordOut } from "./motion";

  /** A word that changes: the old one fades out in .12 s, the new one rises in over .24 s. */
  let { text, attention = false, size = 19 }: { text: string; attention?: boolean; size?: number } = $props();
</script>

<!-- Both words share one grid cell, so the row never changes height while they swap. -->
<span class="swap" style="font-size: {size}px">
  {#key text}
    <span class="word k-ease" class:attention in:wordIn out:wordOut>{text}</span>
  {/key}
</span>

<style>
  .swap {
    display: grid;
  }
  .word {
    grid-area: 1 / 1;
    font-weight: 600;
    color: var(--text);
    transition:
      color 0.24s var(--ease-out),
      font-weight 0.24s var(--ease-out);
  }
  /* The attention rule: a reading that is off turns the warning colour and goes from 600 to 700. */
  .word.attention {
    font-weight: 700;
    color: var(--warn);
  }
</style>
