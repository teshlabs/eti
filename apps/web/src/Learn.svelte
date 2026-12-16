<script lang="ts">
  import type { LearnTopic } from "./lib/learn";
  import { GlassButton, PrimaryButton } from "./ui";

  let {
    topic,
    onBack,
    backLabel = "Back to live",
  }: { topic: LearnTopic; onBack: () => void; backLabel?: string } = $props();
</script>

<section class="screen k-screen learn">
  <header class="topbar">
    <GlassButton size="icon" label={backLabel} onclick={onBack}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
    </GlassButton>
    <span class="spacer" aria-hidden="true"></span>
  </header>

  <section class="head">
    <span class="state" class:active={topic.active}>{topic.stateWord}</span>
    <h1 class="title">{topic.title}</h1>
  </section>

  <section class="block">
    <h2>What this means</h2>
    <p>{topic.means}</p>
  </section>

  <section class="block">
    <h2>Why it matters</h2>
    <p>{topic.matters}</p>
  </section>

  {#if topic.where}
    <section class="panel">
      <h2>{topic.where.heading}</h2>
      <!-- A plain picture of the kind of control, not of the exact mixer: the steps below name the real one. -->
      {#if topic.where.control === "fader"}
        <svg width="100%" viewBox="0 0 318 120" role="img" aria-label={topic.where.direction === "up" ? "Faders with one highlighted and an arrow showing a small move up" : "Faders with one highlighted and an arrow showing a small move down"}>
          <g fill="none" stroke="var(--track)">
            <line x1="40" y1="14" x2="40" y2="106" /><line x1="100" y1="14" x2="100" y2="106" />
            <line x1="160" y1="14" x2="160" y2="106" /><line x1="220" y1="14" x2="220" y2="106" /><line x1="280" y1="14" x2="280" y2="106" />
          </g>
          <g fill="var(--dim)">
            <rect x="30" y="40" width="20" height="10" rx="2" /><rect x="90" y="52" width="20" height="10" rx="2" />
            <rect x="150" y="46" width="20" height="10" rx="2" /><rect x="210" y="56" width="20" height="10" rx="2" />
          </g>
          <rect x="270" y="34" width="20" height="10" rx="2" fill="var(--acc)" />
          <!-- The arrow shows which way, so a volunteer told to bring something up is not shown a move down. -->
          {#if topic.where.direction === "up"}
            <path d="M298 58 L298 38 M293 43 L298 38 L303 43" stroke="var(--acc)" stroke-width="2" fill="none" />
          {:else}
            <path d="M298 38 L298 58 M293 53 L298 58 L303 53" stroke="var(--acc)" stroke-width="2" fill="none" />
          {/if}
        </svg>
      {:else if topic.where.control === "knob" || topic.where.control === "eq"}
        <svg width="100%" viewBox="0 0 318 120" role="img" aria-label="A knob with a small turn marked">
          <circle cx="159" cy="60" r="38" fill="var(--track)" stroke="var(--dim)" stroke-width="2" />
          <line x1="159" y1="60" x2="159" y2="28" stroke="var(--text)" stroke-width="3" stroke-linecap="round" />
          <path d="M 159 16 A 44 44 0 0 1 192 26" stroke="var(--acc)" stroke-width="2.5" fill="none" />
          <path d="M 186 20 L 192 26 L 184 29" stroke="var(--acc)" stroke-width="2.5" fill="none" />
        </svg>
      {/if}
      <ol>
        {#each topic.where.steps as step, i (i)}
          <li>{step}</li>
        {/each}
      </ol>
      {#each topic.notes as note, i (i)}
        <p class="small dim">{note}</p>
      {/each}
    </section>
  {/if}

  <section class="block">
    <h2>Don't overdo it</h2>
    <p class="dim">{topic.careful}</p>
  </section>

  <PrimaryButton size="fix" onclick={onBack}>Got it</PrimaryButton>
</section>

<style>
  .learn {
    gap: 18px;
  }
  .spacer {
    width: 44px;
    height: 44px;
  }
  .head {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .state {
    font-size: 13px;
    font-weight: 600;
    color: var(--dim);
  }
  .state.active {
    color: var(--acc);
  }
  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--text);
  }
  .block {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  p {
    margin: 0;
    font-size: 16px;
    line-height: 23px;
  }
  .dim {
    color: var(--dim);
    font-size: 15px;
    line-height: 21px;
  }
  .panel {
    gap: 12px;
  }
  ol {
    margin: 0;
    padding: 0 0 0 20px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 15px;
    line-height: 21px;
  }
</style>

