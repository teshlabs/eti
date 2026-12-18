<script lang="ts">
  import type { Snippet } from "svelte";
  import { light } from "../lib/haptics";

  /**
   * The button. Act is the amber fill, kept for the one thing on a screen that changes the sound or starts the
   * listening ("Start listening", "I did it"); primary is the solid ink button for the main way forward on any other
   * screen; secondary for the other choices, quiet for the least important, danger for what cannot be undone, danger-quiet for the way into it. States: rest, pressed
   * (a small shrink on the first frame), focused (accent ring), disabled (dim, no press) and loading
   * (the label stays, a bar runs under it, and the press is ignored so it cannot be sent twice).
   */
  let {
    variant = "secondary",
    size = "md",
    full = true,
    loading = false,
    disabled = false,
    type = "button",
    label,
    show,
    onclick,
    children,
  }: {
    variant?: "act" | "primary" | "secondary" | "quiet" | "danger" | "danger-quiet";
    size?: "lg" | "md" | "sm";
    full?: boolean;
    loading?: boolean;
    disabled?: boolean;
    type?: "button" | "submit";
    label?: string;
    /** Only for the component gallery: draws the pressed or focused look without a real touch. */
    show?: "press" | "focus";
    onclick?: (e: MouseEvent) => void;
    children: Snippet;
  } = $props();
</script>

<button
  {type}
  class="btn {variant} {size}"
  class:full
  class:loading
  class:force-press={show === "press"}
  class:force-focus={show === "focus"}
  aria-label={label}
  aria-busy={loading || undefined}
  disabled={disabled}
  onclick={(e) => {
    if (loading) return;
    light();
    onclick?.(e);
  }}
>
  {@render children()}
  {#if loading}<span class="bar" aria-hidden="true"></span>{/if}
</button>

<style>
  .btn {
    position: relative;
    overflow: hidden;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--s2);
    border-radius: var(--r-md);
    border: 1.5px solid transparent;
    letter-spacing: -0.01em;
    padding: 0 var(--s5);
    font-weight: 600;
    font-size: 17px;
    letter-spacing: -0.005em;
    cursor: pointer;
    text-align: center;
    text-decoration: none;
  }
  .full {
    width: 100%;
  }
  .lg {
    min-height: 58px;
    font-size: 18px;
  }
  .md {
    min-height: 48px;
  }
  .sm {
    min-height: 44px;
    font-size: 14px;
    padding: 0 var(--s3);
  }
  .act {
    background: var(--act);
    color: var(--onAct);
    font-weight: 700;
  }
  /* Primary is solid ink: bone on Dark, near-black on Light. Strong enough to find, but it never says "act". */
  .primary {
    background: var(--text);
    color: var(--base);
  }
  /* Secondary is an outline: the hairline ring says "button" without competing with the one primary. */
  .secondary {
    background: transparent;
    color: var(--text);
    border-color: color-mix(in srgb, var(--text) 24%, transparent);
  }
  .quiet {
    background: transparent;
    color: var(--text);
    font-weight: 600;
  }
  /* Danger is solid: it is only used when the danger is the one thing on the screen (feedback, a delete). */
  .danger {
    background: var(--danger);
    color: var(--base);
    border-color: var(--danger);
  }
  /* The way into something that cannot be undone, on a screen about other things: red words only. The
     solid danger button waits in the dialog that asks again. */
  .danger-quiet {
    background: transparent;
    color: var(--danger);
    font-weight: 600;
  }
  .btn:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .btn.loading {
    cursor: progress;
  }
  .bar {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 3px;
    width: 100%;
    background: currentColor;
    opacity: 0.6;
    transform-origin: left;
    animation: sweep 1.1s var(--ease-out) infinite;
  }
  @keyframes sweep {
    from {
      transform: scaleX(0);
    }
    to {
      transform: scaleX(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .bar {
      animation: none;
    }
  }
</style>
