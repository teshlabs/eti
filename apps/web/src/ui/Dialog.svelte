<script lang="ts">
  import type { Snippet } from "svelte";
  import { fade } from "svelte/transition";
  import { pushOverlay } from "../lib/back-stack";
  import { prefersReducedMotion, rise, leave } from "./motion";
  /**
   * A confirmation in the middle of the screen. It says what will happen and what will be lost, in
   * the body, and always has a way out: the back button, the scrim and the first button all close it.
   * Focus moves in when it opens and the page behind is not reachable while it is open.
   */
  let { open, title, onclose, children, actions }: { open: boolean; title: string; onclose: () => void; children: Snippet; actions: Snippet } = $props();
  let box = $state<HTMLElement | null>(null);
  $effect(() => (open ? pushOverlay(onclose) : undefined));
  $effect(() => {
    if (open && box) box.querySelector<HTMLElement>("input, button")?.focus();
  });
  function keydown(e: KeyboardEvent): void {
    if (e.key === "Escape") onclose();
    if (e.key !== "Tab" || !box) return;
    const f = [...box.querySelectorAll<HTMLElement>("button:not(:disabled), input, [href]")];
    if (f.length === 0) return;
    const first = f[0] as HTMLElement;
    const last = f[f.length - 1] as HTMLElement;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
</script>

{#if open}
  <div class="scrim" role="presentation" onclick={onclose} transition:fade={{ duration: prefersReducedMotion() ? 0 : 140 }}></div>
  <div class="dlg" role="alertdialog" aria-modal="true" aria-label={title} tabindex="-1" bind:this={box} onkeydown={keydown} in:rise out:leave>
    <h2 class="t-card">{title}</h2>
    <div class="body stack">{@render children()}</div>
    <div class="actions">{@render actions()}</div>
  </div>
{/if}

<style>
  .scrim {
    position: fixed;
    inset: 0;
    background: var(--scrim);
    z-index: 60;
  }
  .dlg {
    position: fixed;
    z-index: 61;
    left: 50%;
    top: 50%;
    translate: -50% -50%;
    width: min(calc(100vw - 32px), 400px);
    max-height: 85dvh;
    overflow-y: auto;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 28px;
    box-shadow: var(--lift-strong);
    padding: var(--s5);
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }
  .actions {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    margin-top: var(--s2);
  }
</style>
