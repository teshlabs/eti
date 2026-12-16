<script lang="ts">
  import type { Snippet } from "svelte";
  import Aura from "./Aura.svelte";
  import TabBar, { type TabId } from "./TabBar.svelte";
  import { auraState } from "./aura-state.svelte";
  import { pushEnter, pushLeave, tabEnter, tabLeave } from "./motion";

  /**
   * The app's one shell: the single shared Aura (full bleed, behind everything, even on a wide
   * screen where the content narrows to a column), the floating tab bar, and the two nested
   * transitions from spec section 7: a cross-fade with an 8 px rise when the tab itself changes,
   * and inside that, a push-from-the-side slide for navigating within a tab.
   *
   * `tab` and `pushKey` are the two keys a caller re-renders on: changing `tab` alone (tapping the
   * bar) gets the cross-fade; changing `pushKey` while `tab` stays the same (going deeper into a
   * tab, or back) gets the push, in the direction `back` says.
   */
  let {
    tab,
    pushKey,
    back = false,
    showTabs = true,
    onTab,
    children,
  }: {
    tab: TabId;
    pushKey: string;
    back?: boolean;
    showTabs?: boolean;
    onTab: (id: TabId) => void;
    children: Snippet;
  } = $props();
</script>

<div class="shell">
  <Aura fixed strong={auraState.strong} />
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
    {#if showTabs}
      <TabBar active={tab} onselect={onTab} />
    {/if}
  </div>
</div>

<style>
  .shell {
    position: relative;
    min-height: 100dvh;
  }
  .column {
    /* The outgoing and incoming tab share one cell too; the tab bar is fixed, so it takes no row. */
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    position: relative;
    min-height: 100dvh;
    /* Full bleed up to the point the design calls a screen "wide"; past it, a centred reading column. */
    max-width: 520px;
    margin: 0 auto;
  }
  .tabpane {
    grid-area: 1 / 1;
    /* Both screens of a push sit in the same cell while they move, so one can cover the other. */
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-height: 100dvh;
    /* The push slide moves a pane sideways by up to 28 percent; this keeps that from widening the page. */
    overflow-x: clip;
  }
  .pushpane {
    grid-area: 1 / 1;
    min-height: 100dvh;
    will-change: transform, opacity;
    /* The one place the status bar's height is applied, so every screen clears it, edge to edge. */
    padding-top: env(safe-area-inset-top, 0px);
    box-sizing: border-box;
  }
  /* Reserves room at the foot of a tab's own top screen so its content can scroll clear of the
     floating bar, since that screen's own layout does not know the bar is there. */
  .pushpane.tabbed {
    padding-bottom: calc(22px + 64px + env(safe-area-inset-bottom, 0px));
    box-sizing: border-box;
  }
</style>
