<script lang="ts">
  import type { LearnTopic } from "./lib/learn";
  import { Button, TopBar } from "./ui";

  let {
    topic,
    onBack,
    backLabel = "Back to live",
  }: { topic: LearnTopic; onBack: () => void; backLabel?: string } = $props();
</script>

<section class="page learn">
  <TopBar onback={onBack} backLabel={backLabel} />

  <header class="stack">
    <span class="t-label state" class:active={topic.active}>{topic.stateWord}</span>
    <h1 class="t-title">{topic.title}</h1>
  </header>

  <section class="stack">
    <h2 class="t-card">What this means</h2>
    <p class="t-body">{topic.means}</p>
  </section>

  <section class="stack">
    <h2 class="t-card">Why it matters</h2>
    <p class="t-body">{topic.matters}</p>
  </section>

  {#if topic.where}
    <section class="panel">
      <h2 class="t-card">{topic.where.heading}</h2>
      <!-- A plain picture of the kind of control, not of the exact mixer: the steps below name the real one. -->
      {#if topic.where.control === "fader"}
        <svg width="100%" viewBox="0 0 318 120" role="img" aria-label={topic.where.direction === "up" ? "Faders with one highlighted and an arrow showing a small move up" : "Faders with one highlighted and an arrow showing a small move down"}>
          <g fill="none" stroke="var(--faint)">
            <line x1="40" y1="14" x2="40" y2="106" /><line x1="100" y1="14" x2="100" y2="106" />
            <line x1="160" y1="14" x2="160" y2="106" /><line x1="220" y1="14" x2="220" y2="106" /><line x1="280" y1="14" x2="280" y2="106" />
          </g>
          <g fill="var(--dim)">
            <rect x="30" y="40" width="20" height="10" rx="2" /><rect x="90" y="52" width="20" height="10" rx="2" />
            <rect x="150" y="46" width="20" height="10" rx="2" /><rect x="210" y="56" width="20" height="10" rx="2" />
          </g>
          <rect x="270" y="34" width="20" height="10" rx="2" fill="var(--accent)" />
          <!-- The arrow shows which way, so a volunteer told to bring something up is not shown a move down. -->
          {#if topic.where.direction === "up"}
            <path d="M298 58 L298 38 M293 43 L298 38 L303 43" stroke="var(--accent)" stroke-width="2" fill="none" />
          {:else}
            <path d="M298 38 L298 58 M293 53 L298 58 L303 53" stroke="var(--accent)" stroke-width="2" fill="none" />
          {/if}
        </svg>
      {:else if topic.where.control === "knob" || topic.where.control === "eq"}
        <svg width="100%" viewBox="0 0 318 120" role="img" aria-label="A knob with a small turn marked">
          <circle cx="159" cy="60" r="38" fill="var(--track)" stroke="var(--faint)" stroke-width="2" />
          <line x1="159" y1="60" x2="159" y2="28" stroke="var(--text)" stroke-width="3" stroke-linecap="round" />
          <path d="M 159 16 A 44 44 0 0 1 192 26" stroke="var(--accent)" stroke-width="2.5" fill="none" />
          <path d="M 186 20 L 192 26 L 184 29" stroke="var(--accent)" stroke-width="2.5" fill="none" />
        </svg>
      {/if}
      <ol class="t-body">
        {#each topic.where.steps as step, i (i)}
          <li>{step}</li>
        {/each}
      </ol>
      {#each topic.notes as note, i (i)}
        <p class="t-small dim">{note}</p>
      {/each}
    </section>
  {/if}

  <section class="stack">
    <h2 class="t-card">Don't overdo it</h2>
    <p class="t-body dim">{topic.careful}</p>
  </section>

  <Button variant="primary" size="lg" onclick={onBack}>Got it</Button>
</section>

<style>
  .state {
    color: var(--dim);
  }
  .state.active {
    color: var(--accent);
  }
  ol {
    margin: 0;
    padding: 0 0 0 var(--s5);
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
</style>
