<script lang="ts">
  import { formatDuration } from "@eti/engine";
  import type { ServiceSummary } from "./lib/church-memory";
  import { setupLine as lineOf, uniqueName, type Setup } from "./lib/setups";

  let {
    setups,
    currentId,
    mixerLine,
    setupLine,
    setupSaved,
    roomLine,
    hasRoom,
    asking,
    failure,
    services,
    lastNotes,
    resumable,
    batteryLow,
    onSoundcheck,
    onListen,
    onResume,
    onFinishLeftover,
    onSetup,
    onOpenReport,
    onAbout,
    onOpenSetup,
    onAddSetup,
    onRenameSetup,
    onCopySetup,
    onDeleteSetup,
  }: {
    setups: Setup[];
    currentId: string;
    mixerLine: string;
    setupLine: string;
    setupSaved: boolean;
    roomLine: string;
    hasRoom: boolean;
    asking: boolean;
    failure: string;
    services: ServiceSummary[];
    lastNotes: { startedAt: number; notes: string[] } | null;
    resumable: boolean;
    batteryLow: boolean;
    onSoundcheck: () => void;
    onListen: () => void;
    onResume: () => void;
    onFinishLeftover: () => void;
    onSetup: () => void;
    onOpenReport: (id: number) => void;
    onAbout: () => void;
    onOpenSetup: (id: string) => void;
    onAddSetup: (name: string) => void;
    onRenameSetup: (id: string, name: string) => void;
    onCopySetup: (id: string) => void;
    onDeleteSetup: (id: string) => void;
  } = $props();

  const current = $derived(setups.find((s) => s.id === currentId) ?? setups[0]);
  const churchName = $derived(current?.name ?? "My church");
  let mode = $state<"none" | "add" | "rename" | "delete">("none");
  let nameDraft = $state("");

  function begin(next: "add" | "rename" | "delete"): void {
    mode = next;
    nameDraft = next === "rename" ? (current?.name ?? "") : next === "add" ? uniqueName("New setup", setups) : "";
  }
  function submitName(): void {
    if (mode === "add") onAddSetup(nameDraft);
    else if (mode === "rename" && current) onRenameSetup(current.id, nameDraft);
    mode = "none";
  }

  const day = (ms: number): string => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const resultWord = (s: ServiceSummary): string => (s.inRangeShare === null ? "No levels" : `${Math.round(s.inRangeShare * 100)}% good`);
  const lastLabel = $derived(lastNotes ? `From ${day(lastNotes.startedAt)}` : "From last Sunday");
</script>

<section class="home">
  <div class="top">
    <span class="brand">Tesh Labs</span>
    <span class="chips">
      <span class="chip">Works offline</span>
      <button class="about" onclick={onAbout}>About</button>
    </span>
  </div>

  <section class="church">
    <span class="kicker">{setups.length > 1 ? "Your setups" : "Your setup"}</span>
    <h1>{churchName}</h1>
    <p class="dim">{setupSaved ? `${mixerLine} · ${setupLine}` : "Tell Etí what you have and learn the room. It takes about five minutes."}</p>
    <p class="dim small">{roomLine}</p>
  </section>

  {#if setups.length > 1}
    <section class="setups" aria-label="Your setups">
      {#each setups as s (s.id)}
        <button class="setuprow" class:on={s.id === currentId} aria-current={s.id === currentId ? "true" : undefined} onclick={() => onOpenSetup(s.id)} disabled={asking}>
          <span class="rowname">{s.name}</span>
          <span class="dim small">{s.id === currentId ? "In use" : lineOf(s)}</span>
        </button>
      {/each}
    </section>
  {/if}

  {#if mode === "delete" && current}
    <div class="panel" role="alertdialog" aria-label="Delete {current.name}">
      <h2>Delete {current.name}?</h2>
      <p class="dim">Its inputs, mixer, room check and past services will be gone from this phone.</p>
      <div class="row">
        <button class="solid" onclick={() => { mode = "none"; onDeleteSetup(current.id); }}>Delete {current.name}</button>
        <button class="ghost" onclick={() => (mode = "none")}>Keep it</button>
      </div>
    </div>
  {:else if mode === "add" || mode === "rename"}
    <form class="panel" onsubmit={(e) => { e.preventDefault(); submitName(); }}>
      <label class="label" for="setup-name-draft">{mode === "add" ? "Name of the new setup" : "New name"}</label>
      <input id="setup-name-draft" class="field" bind:value={nameDraft} maxlength="40" autocomplete="off" />
      <div class="row">
        <button class="solid" type="submit">{mode === "add" ? "Add setup" : "Save name"}</button>
        <button class="ghost" type="button" onclick={() => (mode = "none")}>Cancel</button>
      </div>
    </form>
  {:else}
    <div class="manage">
      <button class="ghost" onclick={() => begin("add")} disabled={asking}>Add a setup</button>
      <button class="ghost" onclick={() => begin("rename")} disabled={asking}>Rename</button>
      <button class="ghost" onclick={() => onCopySetup(currentId)} disabled={asking}>Copy this setup</button>
      <button class="ghost" onclick={() => begin("delete")} disabled={asking}>Delete</button>
    </div>
  {/if}

  {#if resumable}
    <section class="panel resume" role="status">
      <h2>Pick up where you left off?</h2>
      <p class="dim">A service was still running when Etí last stopped. Nothing was lost.</p>
      <div class="row">
        <button class="solid" onclick={onResume} disabled={asking}>Carry on</button>
        <button class="ghost" onclick={onFinishLeftover}>Finish and see the report</button>
      </div>
    </section>
  {/if}

  <button class="big accent" onclick={setupSaved ? onSoundcheck : onSetup}>
    <span class="t">{setupSaved ? (hasRoom ? "Do the soundcheck again" : "Start soundcheck") : "Set up your church"}</span>
    <span class="s">{setupSaved ? "About 5 minutes. Best before service." : "About 5 minutes. Do this once."}</span>
  </button>
  <button class="big outline" onclick={onListen} disabled={asking}>
    <span class="t">{asking ? "Waiting for the microphone" : "Service has started? Listen now"}</span>
    <span class="s dim">{hasRoom ? "Uses the last room check" : "Etí asks to use the microphone. Sound stays on this phone."}</span>
  </button>
  {#if failure}<p class="notice" role="alert">{failure}</p>{/if}
  {#if batteryLow}<p class="dim small" role="status">The battery is low. Plug in before a long service if you can.</p>{/if}

  {#if lastNotes && lastNotes.notes.length > 0}
    <section class="panel">
      <h2>{lastLabel}</h2>
      <ul>
        {#each lastNotes.notes as note, i (i)}
          <li><span aria-hidden="true">·</span><span>{note}</span></li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if services.length > 0}
    <section class="past">
      <h2>Past services</h2>
      {#each services as s (s.id)}
        <button class="pastrow" onclick={() => onOpenReport(s.id)}>
          <span>{day(s.startedAt)} · {formatDuration(s.durationSeconds)}</span>
          <span class="dim">{resultWord(s)}</span>
        </button>
      {/each}
    </section>
  {/if}

  <button class="change" onclick={onSetup}>Change your setup</button>
</section>

<style>
  .home {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
  }
  .brand {
    font-weight: 600;
    font-size: 17px;
  }
  .chips {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .chip {
    font-size: 13px;
    color: var(--dim);
    border: 1px solid var(--border-strong);
    border-radius: 999px;
    padding: 4px 10px;
  }
  .about {
    min-height: 44px;
    min-width: 44px;
    background: transparent;
    border: 0;
    color: var(--text);
    font: inherit;
    font-size: 14px;
    text-decoration: underline;
    cursor: pointer;
  }
  .setups {
    display: flex;
    flex-direction: column;
  }
  .setuprow {
    min-height: 56px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    text-align: left;
    background: transparent;
    border: 0;
    border-bottom: 1px solid #2c2c28;
    color: var(--text);
    font: inherit;
    padding: 6px 0;
    cursor: pointer;
  }
  .setuprow.on .rowname {
    font-weight: 600;
  }
  .rowname {
    font-size: 16px;
  }
  .manage {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .church {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .kicker {
    font-size: 13px;
    font-weight: 600;
    color: var(--dim);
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
    font-size: 15px;
    line-height: 20px;
  }
  .dim {
    color: var(--dim);
  }
  .small {
    font-size: 13px;
    line-height: 18px;
  }
  .big {
    min-height: 64px;
    border-radius: 14px;
    padding: 0 18px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    text-align: left;
    font: inherit;
    cursor: pointer;
  }
  .big:disabled {
    opacity: 0.7;
    cursor: default;
  }
  .accent {
    border: 0;
    background: var(--accent);
    color: #0e0e0c;
  }
  .outline {
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
  }
  .t {
    font-size: 18px;
    font-weight: 600;
  }
  .accent .s {
    font-size: 13px;
  }
  .outline .t {
    font-size: 16px;
  }
  .outline .s {
    font-size: 13px;
  }
  .panel {
    background: var(--panel);
    border-radius: 14px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 15px;
    line-height: 20px;
  }
  li {
    display: grid;
    grid-template-columns: 20px minmax(0, 1fr);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .solid,
  .ghost {
    min-height: 44px;
    border-radius: 10px;
    padding: 0 16px;
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
  .solid {
    border: 0;
    background: var(--text);
    color: #0e0e0c;
    font-weight: 600;
  }
  .ghost {
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
  }
  .past {
    display: flex;
    flex-direction: column;
    gap: 2px;
    border-top: 1px solid #2c2c28;
    padding-top: 12px;
  }
  .past h2 {
    margin-bottom: 6px;
  }
  .pastrow {
    min-height: 48px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: transparent;
    border: 0;
    border-bottom: 1px solid #2c2c28;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    padding: 0;
    cursor: pointer;
    text-align: left;
  }
  .change {
    margin-top: auto;
    min-height: 48px;
    background: transparent;
    border: 0;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
</style>
