<script lang="ts">
  import { formatDuration } from "@eti/engine";
  import { onMount } from "svelte";
  import { Header } from "./ui";
  import { listRow, markListShown } from "./ui/motion";
  import type { ServiceSummary } from "./lib/church-memory";

  /** The Reports tab: every saved service, most recent first, each opening its full report. */
  let { services, onOpen }: { services: ServiceSummary[]; onOpen: (id: number) => void } = $props();

  // The first load staggers in once; coming back to this tab later shows the list at rest.
  onMount(() => markListShown("reports"));

  const day = (ms: number): string => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const resultWord = (s: ServiceSummary): string => (s.inRangeShare === null ? "No levels" : `${Math.round(s.inRangeShare * 100)} percent good`);
</script>

<div class="screen">
  <Header title="Reports" sub="Past services" />
  <div class="body">
    {#if services.length === 0}
      <p class="empty dim">Nothing yet. A service appears here once it has run for a minute or more.</p>
    {:else}
      <div class="rows">
        {#each services as s, i (s.id)}
          <button class="g row" in:listRow|global={{ key: "reports", index: i }} onclick={() => onOpen(s.id)}>
            <span class="col">
              <span class="day">{day(s.startedAt)}</span>
              <span class="dur dim">{formatDuration(s.durationSeconds)}</span>
            </span>
            <span class="result dim">{resultWord(s)}</span>
          </button>
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .screen {
    position: relative;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
  }
  .body {
    flex: 1;
    overflow-y: auto;
    padding: 4px 16px calc(22px + 64px + env(safe-area-inset-bottom, 0px));
  }
  .empty {
    margin: 24px 0 0;
    font-size: 15px;
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .row {
    border-radius: 18px;
    padding: 14px 16px;
    min-height: 44px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    color: var(--text);
    font-family: inherit;
    letter-spacing: inherit;
    cursor: pointer;
  }
  .col {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .day {
    font-size: 15px;
    font-weight: 600;
  }
  .dur,
  .result {
    font-size: 13px;
  }
</style>
