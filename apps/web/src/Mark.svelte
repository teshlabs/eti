<script lang="ts">
  // The Etí mark, drawn from the same strokes as icon.svg so it stays exactly the logo.
  // With the second logo chosen it sits black on a small cream tile, the same on both themes.
  import { logo } from "./lib/logo.svelte";
  let { size = 24 }: { size?: number } = $props();
</script>

{#if logo.style === "cream"}
  <svg width={size} height={size} viewBox="0 0 512 512" role="img" aria-label="Etí">
    <rect width="512" height="512" rx="112" fill="#f2ede2" />
    <g fill="none" stroke="#121110" stroke-width="32" stroke-linecap="round">
      <path d="M176 360V188a80 80 0 0 1 160 0v28" />
      <path d="M336 216c0 56-40 64-40 112a56 56 0 0 1-56 56" />
      <path d="M256 188v68" />
    </g>
  </svg>
{:else}
  <svg width={size} height={size} viewBox="96 96 320 320" role="img" aria-label="Etí" fill="none" stroke="currentColor" stroke-width="28" stroke-linecap="round">
    <path d="M176 360V188a80 80 0 0 1 160 0v28" />
    <path d="M336 216c0 56-40 64-40 112a56 56 0 0 1-56 56" />
    <path d="M256 188v68" />
  </svg>
{/if}
