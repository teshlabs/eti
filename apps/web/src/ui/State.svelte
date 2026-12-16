<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "./Icon.svelte";
  /**
   * The three states every list and screen needs: empty (nothing yet, and what to do), loading (it is
   * coming, in the same space so nothing jumps) and error (what to do, never what broke).
   */
  let { kind, title, children, action }: { kind: "empty" | "loading" | "error"; title: string; children?: Snippet; action?: Snippet } = $props();
</script>

<div class="state {kind}" role={kind === "error" ? "alert" : "status"} aria-busy={kind === "loading" || undefined}>
  {#if kind === "loading"}
    <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
  {:else if kind === "error"}
    <span class="glyph"><Icon name="alert" size={28} /></span>
  {/if}
  <h2 class="t-card">{title}</h2>
  {#if children}<p class="t-small dim">{@render children()}</p>{/if}
  {#if action}<div class="act">{@render action()}</div>{/if}
</div>

<style>
  .state {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: var(--s2);
    padding: var(--s6) var(--s4);
    min-height: 160px;
    justify-content: center;
  }
  .glyph {
    color: var(--danger);
  }
  .act {
    margin-top: var(--s2);
    width: 100%;
    max-width: 280px;
  }
  .dots {
    display: flex;
    gap: 6px;
  }
  .dots i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--faint);
    animation: dot 1.2s ease-in-out infinite;
  }
  .dots i:nth-child(2) {
    animation-delay: 0.15s;
  }
  .dots i:nth-child(3) {
    animation-delay: 0.3s;
  }
  @keyframes dot {
    0%,
    100% {
      opacity: 0.3;
    }
    50% {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dots i {
      animation: none;
      opacity: 0.7;
    }
  }
</style>
