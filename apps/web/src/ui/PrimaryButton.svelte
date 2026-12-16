<script lang="ts">
  import type { Snippet } from "svelte";
  import { light } from "../lib/haptics";

  /**
   * The one filled button on a screen. fix is 54 px, feedback 58, start 66 (Start listening) and
   * bar 52 (the Setup bottom bar, which grows to fill the bar).
   */
  let {
    size = "fix",
    onclick,
    disabled = false,
    children,
  }: { size?: "fix" | "feedback" | "start" | "bar"; onclick?: (e: MouseEvent) => void; disabled?: boolean; children: Snippet } = $props();
</script>

<button class="cap {size}" onclick={(e) => { light(); onclick?.(e); }} {disabled}>{@render children()}</button>

<style>
  button {
    border: 0;
    background: var(--acc);
    color: var(--accText);
    font-family: Inter, "SF Pro Display", system-ui, sans-serif;
    letter-spacing: inherit;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .fix {
    height: 54px;
    font-weight: 700;
    font-size: 16px;
    box-shadow: 0 4px 12px var(--lift);
  }
  .feedback {
    height: 58px;
    font-weight: 800;
    font-size: 17px;
    box-shadow: 0 4px 14px var(--lift);
  }
  .start {
    height: 66px;
    font-weight: 700;
    font-size: 18px;
    box-shadow: 0 6px 16px var(--lift);
  }
  .bar {
    flex: 1;
    height: 52px;
    font-weight: 700;
    font-size: 16px;
  }
</style>
