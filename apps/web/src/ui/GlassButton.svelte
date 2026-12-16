<script lang="ts">
  import type { Snippet } from "svelte";

  /**
   * A glass button. fix is 54 px (beside a primary one), pill is 44 px and sits on its own, icon is a 44 px
   * circle, and ghost is the quiet text button in a bar (no glass of its own).
   */
  let {
    size = "fix",
    label,
    type = "button",
    onclick,
    disabled = false,
    children,
  }: { size?: "fix" | "pill" | "icon" | "ghost"; label?: string; type?: "button" | "submit"; onclick?: (e: MouseEvent) => void; disabled?: boolean; children: Snippet } = $props();
</script>

<button {type} class="cap {size}" class:g={size !== "ghost"} aria-label={label} {onclick} {disabled}>{@render children()}</button>

<style>
  button {
    color: var(--text);
    font-family: Inter, "SF Pro Display", system-ui, sans-serif;
    letter-spacing: inherit;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .fix {
    height: 54px;
    font-weight: 600;
    font-size: 16px;
  }
  .pill {
    height: 44px;
    padding: 0 18px;
    align-self: flex-start;
    font-weight: 600;
    font-size: 14px;
  }
  /* The back control in the pictures is a link, so its 1 px border sits outside the 44 px. */
  .icon {
    box-sizing: content-box;
    width: 44px;
    height: 44px;
    padding: 0;
  }
  .ghost {
    height: 52px;
    padding: 0 18px;
    border: 0;
    background: transparent;
    font-weight: 600;
    font-size: 15px;
  }
</style>
