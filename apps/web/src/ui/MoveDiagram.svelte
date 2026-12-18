<script lang="ts">
  import type { MoveKind } from "../lib/move";

  /**
   * The move, drawn on the control the volunteer will touch: where the fader or knob is now (solid) and where it
   * should go (dashed), with an arrow between. It is drawn in the current text colour, so it sits on the amber cue
   * card, on the red feedback screen and on a plain panel alike. Decorative: the words beside it say the same.
   */
  let { kind, size = 88 }: { kind: Exclude<MoveKind, null>; size?: number } = $props();
</script>

<svg class="move" width={size * 0.5} height={size} viewBox="0 0 44 88" aria-hidden="true" fill="none" stroke="currentColor">
  {#if kind === "fader-down" || kind === "fader-up"}
    {#each [10, 22, 34, 46, 58, 70, 82] as y (y)}<path d="M4 {y}h6" stroke-width="1.5" opacity="0.5" />{/each}
    <path d="M22 6v78" stroke-width="4" stroke-linecap="round" opacity="0.45" />
    {#if kind === "fader-down"}
      <rect x="10" y="22" width="24" height="12" rx="3" fill="currentColor" stroke="none" />
      <rect x="11" y="48" width="22" height="11" rx="3" stroke-width="1.5" stroke-dasharray="3 2.5" />
      <path d="M22 35v10M18 41l4 4 4-4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    {:else}
      <rect x="10" y="50" width="24" height="12" rx="3" fill="currentColor" stroke="none" />
      <rect x="11" y="25" width="22" height="11" rx="3" stroke-width="1.5" stroke-dasharray="3 2.5" />
      <path d="M22 49v-10M18 43l4-4 4 4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    {/if}
  {:else if kind === "knob-down" || kind === "knob-up"}
    <circle cx="22" cy="44" r="15" stroke-width="2.5" />
    <path d={kind === "knob-down" ? "M22 44 L14 34" : "M22 44 L30 34"} stroke-width="3" stroke-linecap="round" />
    <path d={kind === "knob-down" ? "M30 22 A 22 22 0 0 0 12 24" : "M14 22 A 22 22 0 0 1 32 24"} stroke-width="2" stroke-linecap="round" />
    <path d={kind === "knob-down" ? "M15 19 L12 24 L17 26" : "M29 19 L32 24 L27 26"} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  {:else}
    <rect x="8" y="32" width="28" height="24" rx="5" stroke-width="2.5" />
    <rect x="15" y="39" width="14" height="10" rx="2" fill="currentColor" stroke="none" />
  {/if}
</svg>

<style>
  .move {
    flex: none;
    display: block;
  }
</style>
