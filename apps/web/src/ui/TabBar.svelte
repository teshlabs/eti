<script module lang="ts">
  export type TabId = "live" | "setup" | "learn" | "reports";
</script>

<script lang="ts">
  const TABS: { id: TabId; label: string; icon: string }[] = [
    { id: "live", label: "Live", icon: "M3 12h3l3-7 4 14 3-9 2 2h3" },
    { id: "setup", label: "Setup", icon: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4" },
    { id: "learn", label: "Learn", icon: "M4 5h7a3 3 0 0 1 3 3v11a2 2 0 0 0-2-2H4zM20 5h-4a3 3 0 0 0-3 3" },
    { id: "reports", label: "Reports", icon: "M5 20V10M10 20V4M15 20v-7M20 20v-4" },
  ];

  /** The floating tab bar: a glass pill, four items, the active one on an accSoft pill. */
  let { active, onselect }: { active: TabId; onselect: (id: TabId) => void } = $props();
</script>

<nav class="g cap" aria-label="Main">
  {#each TABS as tab (tab.id)}
    <button class="item" class:on={active === tab.id} aria-current={active === tab.id ? "page" : undefined} onclick={() => onselect(tab.id)}>
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d={tab.icon} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
      {tab.label}
    </button>
  {/each}
</nav>

<style>
  nav {
    position: absolute;
    left: 16px;
    right: 16px;
    bottom: calc(22px + env(safe-area-inset-bottom, 0px));
    display: flex;
    gap: 4px;
    padding: 6px;
  }
  .item {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 7px 0;
    /* A link in the pictures: its padding is outside the 44 px minimum. */
    box-sizing: content-box;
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
    background: var(--accSoft);
    color: var(--text);
  }
</style>
