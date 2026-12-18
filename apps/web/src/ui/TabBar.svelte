<script module lang="ts">
  export type TabId = "live" | "setup" | "learn" | "reports" | "settings";
</script>

<script lang="ts">
  import Icon, { type IconName } from "./Icon.svelte";
  import { tick } from "../lib/haptics";
  const ALL: { id: TabId; label: string; icon: IconName }[] = [
    { id: "live", label: "Live", icon: "live" },
    { id: "setup", label: "Setup", icon: "setup" },
    { id: "learn", label: "Learn", icon: "learn" },
    { id: "reports", label: "Reports", icon: "reports" },
    { id: "settings", label: "Settings", icon: "settings" },
  ];

  /**
   * The tab bar, docked to the bottom edge across the whole width (the content column stays centred
   * above it). The current tab has a bar on top, a filled icon and a heavier word, so the place you
   * are is never colour alone. Each tab is at least 44 px tall and an equal share of the width.
   */
  let { active, tabs = ["live", "learn", "reports", "settings"], onselect }: { active: TabId; tabs?: readonly TabId[] | undefined; onselect: (id: TabId) => void } = $props();
  const TABS = $derived(ALL.filter((t) => tabs.includes(t.id)));
</script>

<nav aria-label="Main">
  <div class="inner">
    {#each TABS as tab (tab.id)}
      <button type="button" class="item" class:on={active === tab.id} aria-current={active === tab.id ? "page" : undefined} onclick={() => { tick(); onselect(tab.id); }}>
        <span class="mark k-ease"></span>
        <Icon name={tab.icon} size={22} />
        <span class="name">{tab.label}</span>
      </button>
    {/each}
  </div>
</nav>

<style>
  nav {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
    background: var(--base);
    border-top: 1px solid var(--line);
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }
  .inner {
    display: flex;
    max-width: var(--column);
    margin: 0 auto;
  }
  .item {
    position: relative;
    flex: 1;
    min-height: 56px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    border: 0;
    background: transparent;
    color: var(--dim);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    border-radius: 0;
  }
  .mark {
    position: absolute;
    top: 0;
    left: calc(50% - 12px);
    width: 24px;
    height: 3px;
    border-radius: 0 0 3px 3px;
    background: var(--text);
    transform: scaleX(0);
    transition: transform 0.24s var(--ease-out);
  }
  .on {
    color: var(--text);
    font-weight: 600;
  }
  .on .mark {
    transform: scaleX(1);
  }
  .name {
    letter-spacing: 0.01em;
  }
</style>
