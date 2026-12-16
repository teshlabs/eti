<script lang="ts">
  import { onMount } from "svelte";
  import { Header } from "./ui";
  import { listRow, markListShown } from "./ui/motion";
  import { familyLabel, learnCatalog } from "./lib/learn-catalog";
  import { learnFromProblem, type LearnTopic } from "./lib/learn";
  import type { Problem } from "@eti/knowledge";

  /** The Learn tab: everything the knowledge bank knows, to read any time, not only when a card is live. */
  let { onOpen }: { onOpen: (topic: LearnTopic) => void } = $props();

  const groups = learnCatalog();
  // Staggers in on the first visit only.
  onMount(() => markListShown("learn"));
  function open(problem: Problem): void {
    onOpen(learnFromProblem(problem));
  }
</script>

<div class="screen">
  <Header title="Learn" sub="What Etí knows about" />
  <div class="body">
    {#each groups as group (group.family)}
      <section class="group">
        <h2>{familyLabel(group.family)}</h2>
        <div class="rows">
          {#each group.problems as problem, i (problem.id)}
            <button class="g row" in:listRow|global={{ key: "learn", index: i }} onclick={() => open(problem)}>
              <span class="name">{problem.name}</span>
              {#if !problem.measurable}<span class="note">Not measured yet</span>{/if}
            </button>
          {/each}
        </div>
      </section>
    {/each}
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
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  h2 {
    margin: 0;
    font-size: 13px;
    font-weight: 500;
    color: var(--dim);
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
    font-size: 15px;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
  }
  .note {
    font-size: 12px;
    font-weight: 500;
    color: var(--dim);
    flex: none;
  }
</style>
