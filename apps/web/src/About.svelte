<script lang="ts">
  import { createTapCounter, tapHint } from "./lib/developer-mode";

  let {
    version,
    developerMode,
    onEnableDeveloper,
    onDisableDeveloper,
    onBack,
  }: {
    version: string;
    developerMode: boolean;
    onEnableDeveloper: () => void;
    onDisableDeveloper: () => void;
    onBack: () => void;
  } = $props();

  const counter = createTapCounter();
  let hint = $state("");

  function tapVersion(): void {
    if (developerMode) return;
    const remaining = counter.tap(Date.now());
    hint = tapHint(remaining);
    if (remaining === 0) onEnableDeveloper();
  }
</script>

<section class="stack">
  <button class="back" onclick={onBack}>Back</button>
  <h1>About Etí</h1>
  <p class="dim">
    Etí listens to the room from where the congregation sits and tells the person at the mixer what to change. Sound
    stays on this phone.
  </p>
  <button class="row" onclick={tapVersion} aria-label="Version {version}">
    <span class="dim">Version</span>
    <span>{version}</span>
  </button>
  {#if hint}<p class="dim small" aria-live="polite">{hint}</p>{/if}
  {#if developerMode}
    <div class="card">
      <h2>Developer mode is on</h2>
      <p class="dim small">Shows tools for testing, such as recording a service. Ordinary users do not need it.</p>
      <button class="secondary" onclick={onDisableDeveloper}>Turn developer mode off</button>
    </div>
  {/if}
  <p class="dim small">Etí by Tesh Labs</p>
</section>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  h1 {
    margin: 0;
    font-size: 28px;
    line-height: 32px;
    font-weight: 600;
  }
  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
  p {
    margin: 0;
  }
  .dim {
    color: var(--dim);
  }
  .small {
    font-size: 13px;
    line-height: 18px;
  }
  button {
    font: inherit;
    cursor: pointer;
    min-height: 48px;
    color: var(--text);
  }
  .back {
    align-self: flex-start;
    background: transparent;
    border: 0;
    padding: 0 4px;
    font-weight: 600;
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: var(--panel);
    border: 0;
    border-radius: 14px;
    padding: 0 16px;
  }
  .card {
    background: var(--panel);
    border-radius: 14px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .secondary {
    border: 1.5px solid var(--border-strong);
    background: transparent;
    border-radius: 14px;
    font-weight: 600;
  }
</style>
