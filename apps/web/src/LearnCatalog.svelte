<script lang="ts">
  import { ListGroup, ListRow, SectionHeader } from "./ui";
  import { familyLabel, learnCatalog } from "./lib/learn-catalog";
  import { learnFromProblem, type LearnTopic } from "./lib/learn";
  import type { Problem } from "@eti/knowledge";

  /** The Learn tab: everything the knowledge bank knows, to read any time, not only when a card is live. */
  let { onOpen }: { onOpen: (topic: LearnTopic) => void } = $props();

  const groups = learnCatalog();
  // Staggers in on the first visit only.
  function open(problem: Problem): void {
    onOpen(learnFromProblem(problem));
  }
</script>

<div class="page">
  <header class="stack">
    <h1 class="t-title">Learn</h1>
    <p class="t-small dim">What Etí knows about</p>
  </header>
  {#each groups as group (group.family)}
    <section class="stack">
      <SectionHeader title={familyLabel(group.family)} />
      <ListGroup label={familyLabel(group.family)}>
        {#each group.problems as problem (problem.id)}
          <ListRow title={problem.name} chevron detail={problem.measurable ? undefined : "Not measured yet"} onclick={() => open(problem)} />
        {/each}
      </ListGroup>
    </section>
  {/each}
</div>
