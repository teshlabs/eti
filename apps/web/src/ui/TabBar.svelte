<script module lang="ts">
  export type TabId = "live" | "setup" | "learn" | "reports";
</script>

<script lang="ts">
  import { tick } from "../lib/haptics";
  const TABS: { id: TabId; label: string; icon: string }[] = [
    { id: "live", label: "Live", icon: "M3 12h3l3-7 4 14 3-9 2 2h3" },
    { id: "setup", label: "Setup", icon: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4" },
    { id: "learn", label: "Learn", icon: "M4 5h7a3 3 0 0 1 3 3v11a2 2 0 0 0-2-2H4zM20 5h-4a3 3 0 0 0-3 3" },
    { id: "reports", label: "Reports", icon: "M5 20V10M10 20V4M15 20v-7M20 20v-4" },
  ];

  /** The floating tab bar: a glass pill, four items, the active one marked by a pill that slides to it. */
  let { active, onselect }: { active: TabId; onselect: (id: TabId) => void } = $props();

  let nav: HTMLElement | undefined = $state();
  const items = new Map<TabId, HTMLElement>();
  let pill = $state<{ left: number; width: number } | null>(null);

  function registerItem(node: HTMLElement, id: TabId): { destroy(): void } {
    items.set(id, node);
    return { destroy: () => items.delete(id) };
  }

  function place(): void {
    const el = items.get(active);
    if (!nav || !el) return;
    const navBox = nav.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    pill = { left: box.left - navBox.left, width: box.width };
  }

  $effect(() => {
    // Re-read on every change of the active tab; also watch the bar's own size, so a width
    // change (resize, orientation, 130 percent font size) keeps the pill on the right item.
    active;
    place();
    if (!nav || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(place);
    ro.observe(nav);
    return () => ro.disconnect();
  });
</script>

<nav class="g cap" aria-label="Main" bind:this={nav}>
  {#if pill}
    <span class="pill k-ease" style="transform: translateX({pill.left}px); width: {pill.width}px" aria-hidden="true"></span>
  {/if}
  {#each TABS as tab (tab.id)}
    <button
      class="item"
      class:on={active === tab.id}
      aria-current={active === tab.id ? "page" : undefined}
      use:registerItem={tab.id}
      onclick={() => { tick(); onselect(tab.id); }}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d={tab.icon} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
      {tab.label}
    </button>
  {/each}
</nav>

<style>
  nav {
    position: fixed;
    left: 50%;
    bottom: calc(22px + env(safe-area-inset-bottom, 0px));
    width: calc(min(520px, 100vw) - 32px);
    transform: translateX(-50%);
    display: flex;
    gap: 4px;
    padding: 6px;
  }
  .pill {
    position: absolute;
    top: 6px;
    bottom: 6px;
    left: 0;
    border-radius: 22px;
    background: var(--accSoft);
    transition: transform 0.32s var(--ease-out), width 0.32s var(--ease-out);
    pointer-events: none;
  }
  .item {
    position: relative;
    flex: 1;
    /* A link in the pictures: its padding sits outside the 44 px minimum. */
    box-sizing: content-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 7px 0;
    min-height: 44px;
    border: 0;
    border-radius: 22px;
    background: transparent;
    color: var(--dim);
    font-family: inherit;
    letter-spacing: inherit;
    font-size: 10.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .item.on {
    color: var(--text);
  }
</style>
