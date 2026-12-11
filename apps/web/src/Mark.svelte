<script lang="ts">
  // The Etí mark, drawn from the same strokes as icon.svg so it stays exactly the logo.
  let { size = 24 }: { size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="96 96 320 320" role="img" aria-label="Etí" fill="none" stroke="currentColor" stroke-width="28" stroke-linecap="round">
  <path d="M176 360V188a80 80 0 0 1 160 0v28" />
  <path d="M336 216c0 56-40 64-40 112a56 56 0 0 1-56 56" />
  <path d="M256 188v68" />
</svg>
