<script lang="ts">
  import type { Snippet } from "svelte";
  import { onDestroy } from "svelte";
  import { pushOverlay } from "../lib/back-stack";
  import { fade } from "svelte/transition";
  import { sheetDrop, sheetRise, prefersReducedMotion } from "./motion";
  import { createSpringDriver, SPRING_SHEET, type SpringDriver } from "./spring";
  import { createVelocityTracker, dragOffset, shouldDismiss } from "./sheet-gesture";

  /**
   * A bottom sheet: rises on a spring, closes with the back button first, and can be dragged down
   * to dismiss. Everything that moves is a transform, so it stays on the compositor.
   */
  let { open, label, onclose, children }: { open: boolean; label: string; onclose: () => void; children: Snippet } = $props();

  let panel = $state<HTMLElement | null>(null);
  let dragging = false;
  let startY = 0;
  let skipOut = false;
  const tracker = createVelocityTracker();
  let driver: SpringDriver | null = null;

  $effect(() => (open ? pushOverlay(onclose) : undefined));

  function apply(y: number): void {
    if (panel) panel.style.transform = `translateY(${y}px)`;
  }

  function down(event: PointerEvent): void {
    if (!panel) return;
    dragging = true;
    startY = event.clientY;
    tracker.reset();
    tracker.add(event.clientY, event.timeStamp);
    driver?.stop();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent): void {
    if (!dragging) return;
    tracker.add(event.clientY, event.timeStamp);
    apply(dragOffset(event.clientY - startY));
  }
  function up(event: PointerEvent): void {
    if (!dragging || !panel) return;
    dragging = false;
    const offset = Math.max(0, event.clientY - startY);
    const height = panel.getBoundingClientRect().height;
    const velocity = tracker.velocity();
    const dismiss = shouldDismiss({ offset, velocity, height });
    const reduced = prefersReducedMotion();
    driver = createSpringDriver(dragOffset(event.clientY - startY), SPRING_SHEET, apply, {
      reduced,
      onSettled: () => {
        if (dismiss) {
          // Already off screen, so the leave animation must not play it again from the top.
          skipOut = true;
          onclose();
        }
      },
    });
    // Springs run in 0 to 1 units elsewhere; here the unit is pixels, so the target is a distance.
    driver.set(dismiss ? height : 0, velocity);
  }

  function dropOrSkip(node: Element): ReturnType<typeof sheetDrop> {
    if (skipOut) {
      skipOut = false;
      return { duration: 0, easing: (t) => t, css: () => "" };
    }
    return sheetDrop(node);
  }

  onDestroy(() => driver?.stop());
</script>

{#if open}
  <div class="backdrop" role="presentation" onclick={onclose} transition:fade={{ duration: prefersReducedMotion() ? 0 : 160 }}></div>
  <div class="panel" role="dialog" aria-modal="true" aria-label={label} bind:this={panel} in:sheetRise out:dropOrSkip>
    <div class="grab" role="presentation" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
      <span class="handle"></span>
    </div>
    {@render children()}
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: var(--scrim);
    z-index: 40;
  }
  .panel {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 41;
    margin: 0 auto;
    max-width: var(--column);
    background: var(--surface);
    border: 1px solid var(--line);
    border-bottom: 0;
    border-radius: 28px 28px 0 0;
    box-shadow: var(--lift-strong);
    padding: 0 var(--pad) calc(var(--pad) + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-height: 85dvh;
    overflow-y: auto;
    will-change: transform;
  }
  .grab {
    /* A 44 px tall strip is the touch target for the drag; the visible handle is only a small bar. */
    min-height: 44px;
    display: flex;
    align-items: center;
    justify-content: center;
    touch-action: none;
    cursor: grab;
  }
  .handle {
    width: 36px;
    height: 4px;
    border-radius: 2px;
    background: var(--faint);
  }
</style>
