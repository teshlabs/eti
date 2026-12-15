<script lang="ts">
  /** Progress over a real window of time: the bar fills over `windowMs`, linearly, with a transform. */
  let { windowMs }: { windowMs: number } = $props();
</script>

<div class="cap track" role="progressbar" aria-label="Checking" aria-valuemin="0" aria-valuemax="100">
  <!-- Keyed on the window so a new check starts again from empty. -->
  {#key windowMs}<div class="k-fl cap fill" style="animation-duration: {windowMs}ms"></div>{/key}
</div>

<style>
  .track {
    height: 8px;
    background: var(--track);
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: var(--acc);
  }
</style>
