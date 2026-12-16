<script lang="ts">
  /**
   * The ear mark. Used with intent in four places only: launch, sign-in, Home and the listening
   * indicator. It is drawn in the current text colour so it follows the theme.
   */
  let { size = 32, label = "Etí" }: { size?: number; label?: string } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 512 512" role="img" aria-label={label}>
  <rect width="512" height="512" rx="112" fill="var(--raised)" stroke="var(--line)" stroke-width="8" />
  <g fill="none" stroke="var(--text)" stroke-width="28" stroke-linecap="round">
    <path d="M176 360V188a80 80 0 0 1 160 0v28" />
    <path d="M336 216c0 56-40 64-40 112a56 56 0 0 1-56 56" />
    <path d="M256 188v68" />
  </g>
</svg>
