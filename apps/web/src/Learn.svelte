<script lang="ts">
  import type { LearnTopic } from "./lib/learn";

  let {
    topic,
    onBack,
    backLabel = "Back to live",
  }: { topic: LearnTopic; onBack: () => void; backLabel?: string } = $props();

  const accent = $derived(topic.active ? "#ff5a1f" : "#b4b1a9");
</script>

<section class="learn">
  <div class="top">
    <button class="back" onclick={onBack}>{backLabel}</button>
  </div>

  <header>
    <span class="state" style:color={accent}>{topic.stateWord}</span>
    <h1>{topic.title}</h1>
  </header>

  <section class="block">
    <h2>What this means</h2>
    <p>{topic.means}</p>
  </section>

  <section class="block">
    <h2>Why it matters</h2>
    <p>{topic.matters}</p>
  </section>

  {#if topic.where}
    <section class="where">
      <h2>{topic.where.heading}</h2>
      <!-- A plain picture of the kind of control, not of the exact mixer: the steps below name the real one. -->
      {#if topic.where.control === "fader"}
        <svg width="100%" viewBox="0 0 318 120" role="img" aria-label={topic.where.direction === "up" ? "Faders with one highlighted and an arrow showing a small move up" : "Faders with one highlighted and an arrow showing a small move down"}>
          <g fill="none" stroke="#3d3d37">
            <line x1="40" y1="14" x2="40" y2="106" /><line x1="100" y1="14" x2="100" y2="106" />
            <line x1="160" y1="14" x2="160" y2="106" /><line x1="220" y1="14" x2="220" y2="106" /><line x1="280" y1="14" x2="280" y2="106" />
          </g>
          <g fill="#4a4a44">
            <rect x="30" y="40" width="20" height="10" rx="2" /><rect x="90" y="52" width="20" height="10" rx="2" />
            <rect x="150" y="46" width="20" height="10" rx="2" /><rect x="210" y="56" width="20" height="10" rx="2" />
          </g>
          <rect x="270" y="34" width="20" height="10" rx="2" fill="#ff5a1f" />
          <!-- The arrow shows which way, so a volunteer told to bring something up is not shown a move down. -->
          {#if topic.where.direction === "up"}
            <path d="M298 58 L298 38 M293 43 L298 38 L303 43" stroke="#ff5a1f" stroke-width="2" fill="none" />
          {:else}
            <path d="M298 38 L298 58 M293 53 L298 58 L303 53" stroke="#ff5a1f" stroke-width="2" fill="none" />
          {/if}
        </svg>
      {:else if topic.where.control === "knob" || topic.where.control === "eq"}
        <svg width="100%" viewBox="0 0 318 120" role="img" aria-label="A knob with a small turn marked">
          <circle cx="159" cy="60" r="38" fill="#2c2c28" stroke="#4a4a44" stroke-width="2" />
          <line x1="159" y1="60" x2="159" y2="28" stroke="#ecebe6" stroke-width="3" stroke-linecap="round" />
          <path d="M 159 16 A 44 44 0 0 1 192 26" stroke="#ff5a1f" stroke-width="2.5" fill="none" />
          <path d="M 186 20 L 192 26 L 184 29" stroke="#ff5a1f" stroke-width="2.5" fill="none" />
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

  <button class="got" onclick={onBack}>Got it</button>
</section>

<style>
  .learn {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .top {
    display: flex;
    align-items: center;
    min-height: 44px;
  }
  .back {
    min-height: 44px;
    background: transparent;
    border: 0;
    padding: 0;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
  header {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .state {
    font-size: 13px;
    font-weight: 600;
  }
  h1 {
    margin: 0;
    font-size: 34px;
    letter-spacing: -0.01em;
    line-height: 38px;
    font-weight: 600;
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
  .where {
    background: var(--panel);
    border-radius: 14px;
    padding: 16px;
    display: flex;
    flex-direction: column;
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
  .got {
    min-height: 52px;
    border-radius: 12px;
    border: 0;
    background: var(--text);
    color: #0e0e0c;
    font: inherit;
    font-size: 17px;
    font-weight: 600;
    cursor: pointer;
  }
</style>
