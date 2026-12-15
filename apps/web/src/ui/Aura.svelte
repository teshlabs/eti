<script lang="ts">
  /**
   * The two slow blobs behind everything. Strong grows both by 1.35 and lifts the second (the
   * feedback screen). `fixed` is how Shell mounts the one shared aura: pinned to the viewport so it
   * stays full bleed behind the centred column on a wide screen, instead of following a screen's own box.
   */
  let { strong = false, fixed = false }: { strong?: boolean; fixed?: boolean } = $props();
</script>

<!-- Growing is a transform on a wrapper, so the drift animation on the inner blob keeps its own transform. -->
<div class="aura" class:fixed aria-hidden="true">
  <div class="a" class:strong><div class="k-bA blob" style="background: radial-gradient(circle, var(--blobA), transparent 68%)"></div></div>
  <div class="b" class:strong><div class="k-bB blob" style="background: radial-gradient(circle, var(--blobB), transparent 70%)"></div></div>
</div>

<style>
  .aura {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .aura.fixed {
    position: fixed;
  }
  .a,
  .b {
    position: absolute;
    transition: transform 0.6s var(--ease-out);
  }
  .a {
    left: -120px;
    top: -140px;
    width: 460px;
    height: 460px;
    transform-origin: 0 0;
  }
  .b {
    right: -160px;
    top: 220px;
    width: 420px;
    height: 420px;
    transform-origin: 100% 0;
  }
  .a.strong {
    transform: scale(1.35);
  }
  /* The second blob moves up 100 px as it grows: 220 to 120. */
  .b.strong {
    transform: translateY(-100px) scale(1.35);
  }
  .blob {
    width: 100%;
    height: 100%;
    border-radius: 50%;
  }
  @media (prefers-reduced-motion: reduce) {
    .a,
    .b {
      transition-duration: 0.15s;
    }
  }
</style>
