<script lang="ts">
  import type { Snippet } from "svelte";
  import TabBar, { type TabId } from "./TabBar.svelte";
  import Toast from "./Toast.svelte";
  import { pushEnter, pushLeave, tabEnter, tabLeave } from "./motion";

  /**
   * The app's one shell: a docked tab bar, the toast host, and the two nested transitions: a
   * fade-through when the tab itself changes (the old tab is gone before the new one shows, so the
   * two never sit on top of each other), and inside it a push-from-the-side slide for going deeper
   * within a tab, in the direction `back` says.
   *
   * `tab` and `pushKey` are the two keys a caller re-renders on: changing `tab` alone gets the
   * fade-through; changing `pushKey` while `tab` stays the same gets the push. `tabs` lists the tabs
   * the bar offers.
   */
  let {
    tab,
    pushKey,
    back = false,
    showTabs = true,
    tabs,
    onTab,
    children,
  }: {
    tab: TabId;
    pushKey: string;
    back?: boolean;
    showTabs?: boolean;
    tabs?: readonly TabId[] | undefined;
    onTab: (id: TabId) => void;
    children: Snippet;
  } = $props();
</script>

<div class="shell">
  <!-- Content scrolls under the clock and battery icons; this keeps them on a solid strip the colour of the page. -->
  <div class="statusbar" aria-hidden="true"></div>
  <div class="column">
    {#key tab}
      <div class="tabpane" in:tabEnter out:tabLeave>
        {#key pushKey}
          <div class="pushpane" class:tabbed={showTabs} in:pushEnter={{ back }} out:pushLeave={{ back }}>
            {@render children()}
          </div>
        {/key}
      </div>
    {/key}
  </div>
  {#if showTabs}<TabBar active={tab} {tabs} onselect={onTab} />{/if}
  <Toast />
</div>

<style>
  .shell {
    position: relative;
    min-height: 100dvh;
  }
  .statusbar {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: env(safe-area-inset-top, 0px);
    background: var(--base);
    z-index: 35;
    pointer-events: none;
  }
  .column {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    position: relative;
    min-height: 100dvh;
    /* One centred column, never stretched on a tablet or desktop. */
    max-width: var(--column);
    margin: 0 auto;
  }
  .tabpane {
    grid-area: 1 / 1;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-height: 100dvh;
    overflow-x: clip;
  }
  .pushpane {
    grid-area: 1 / 1;
    min-height: 100dvh;
    /* The one place the status bar's height is applied, so every screen clears it, edge to edge. */
    padding-top: env(safe-area-inset-top, 0px);
  }
  /* Room at the foot so content scrolls clear of the docked bar (56 px) and the home bar. */
  .pushpane.tabbed {
    padding-bottom: calc(56px + env(safe-area-inset-bottom, 0px));
  }
</style>
