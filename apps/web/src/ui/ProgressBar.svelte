<script lang="ts">
  /** Progress over a real window of time: the bar fills over `windowMs`, linearly, with a transform. */
  let { windowMs, label = "Checking" }: { windowMs: number; label?: string } = $props();
</script>

<div class="track" role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax="100">
  {#key windowMs}<div class="k-fl fill" style="animation-duration: {windowMs}ms"></div>{/key}
</div>

<style>
  .track {
    height: 6px;
    border-radius: 3px;
    background: var(--track);
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: var(--accent);
  }
</style>
