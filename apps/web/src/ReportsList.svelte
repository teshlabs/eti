<script lang="ts">
  import { formatDuration } from "@eti/engine";
  import { ListGroup, ListRow, State } from "./ui";
  import type { ServiceSummary } from "./lib/church-memory";

  /** The Reports tab: every saved service, most recent first, each opening its full report. */
  let { services, onOpen }: { services: ServiceSummary[]; onOpen: (id: number) => void } = $props();

  // The first load staggers in once; coming back to this tab later shows the list at rest.

  const day = (ms: number): string => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const resultWord = (s: ServiceSummary): string => (s.inRangeShare === null ? "No levels" : `${Math.round(s.inRangeShare * 100)} percent good`);
</script>

<div class="page">
  <header class="stack">
    <h1 class="t-title">Reports</h1>
    <p class="t-small dim">Past services</p>
  </header>
  {#if services.length === 0}
    <State kind="empty" title="No services yet">A service appears here once it has run for a minute or more.</State>
  {:else}
    <ListGroup label="Past services">
      {#each services as s (s.id)}
        <ListRow title={day(s.startedAt)} detail={formatDuration(s.durationSeconds)} value={resultWord(s)} chevron onclick={() => onOpen(s.id)} />
      {/each}
    </ListGroup>
  {/if}
</div>
