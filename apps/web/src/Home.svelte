<script lang="ts">
  import { formatDuration } from "@eti/engine";
  import type { ServiceSummary } from "./lib/church-memory";
  import Mark from "./Mark.svelte";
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
    <Mark size={22} />
    <button class="about" onclick={onAbout}>About</button>
  </div>

  <section class="church">
    <h1>{churchName}</h1>
    <p class="dim">{setupSaved ? `${mixerLine} · ${setupLine}` : "Tell Etí what you have and learn the room. It takes about five minutes."}</p>
    <p class="dim small">{roomLine}. Works offline.</p>
  </section>

  {#if resumable}
    <section class="block resume" role="status">
      <h2>Pick up where you left off?</h2>
      <p class="dim">A service was still running when Etí last stopped. Nothing was lost.</p>
      <div class="row">
        <button class="solid" onclick={onResume} disabled={asking}>Carry on</button>
        <button class="ghost" onclick={onFinishLeftover}>Finish and see the report</button>
      </div>
    </section>
  {/if}

  <div class="actions">
    {#if !setupSaved}
      <button class="big accent" onclick={onSetup}>
        <span class="t">Set up your church</span>
        <span class="s">About 5 minutes. Do this once.</span>
      </button>
    {:else if !hasRoom}
      <!-- Without a room check the next thing to do is the check, so it carries the orange. -->
      <button class="big accent" onclick={onSoundcheck}>
        <span class="t">Do the room check</span>
        <span class="s">About 5 minutes. Best before service.</span>
      </button>
      <button class="big outline" onclick={onListen} disabled={asking}>
        <span class="t">{asking ? "Waiting for the microphone" : "Start listening"}</span>
        <span class="s dim">Etí asks to use the microphone. Sound stays on this phone.</span>
      </button>
    {:else}
      <button class="big accent" onclick={onListen} disabled={asking}>
        <span class="t">{asking ? "Waiting for the microphone" : "Start listening"}</span>
        <span class="s">Uses the last room check. Sound stays on this phone.</span>
      </button>
      <button class="textlink" onclick={onSoundcheck}>Do the room check again</button>
    {/if}
  </div>
  {#if failure}<p class="notice" role="alert">{failure}</p>{/if}
  {#if batteryLow}<p class="dim small" role="status">The battery is low. Plug in before a long service if you can.</p>{/if}

  {#if lastNotes && lastNotes.notes.length > 0}
    <section class="block">
      <h2>Next Sunday</h2>
      <p class="small dim">{lastLabel}</p>
      <ul>
        {#each lastNotes.notes as note, i (i)}
          <li>{note}</li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if services.length > 0}
    <section class="block">
      <h2>Past services</h2>
      {#each services as s (s.id)}
        <button class="pastrow" onclick={() => onOpenReport(s.id)}>
          <span>{day(s.startedAt)} · {formatDuration(s.durationSeconds)}</span>
          <span class="dim">{resultWord(s)}</span>
        </button>
      {/each}
    </section>
  {/if}

  <section class="block" aria-label="Your setups">
    <h2>{setups.length > 1 ? "Your setups" : "Your setup"}</h2>
    {#each setups as s (s.id)}
      <button class="setuprow" class:on={s.id === currentId} aria-current={s.id === currentId ? "true" : undefined} onclick={() => onOpenSetup(s.id)} disabled={asking}>
        <span class="rowname">{s.name}</span>
        <span class="dim small">{s.id === currentId ? "In use" : lineOf(s)}</span>
      </button>
    {/each}

    {#if mode === "delete" && current}
      <div class="confirm" role="alertdialog" aria-label="Delete {current.name}">
        <h3>Delete {current.name}?</h3>
        <p class="dim">Its inputs, mixer, room check and past services will be gone from this phone.</p>
        <div class="row">
          <button class="solid" onclick={() => { mode = "none"; onDeleteSetup(current.id); }}>Delete {current.name}</button>
          <button class="ghost" onclick={() => (mode = "none")}>Keep it</button>
        </div>
      </div>
    {:else if mode === "add" || mode === "rename"}
      <form class="confirm" onsubmit={(e) => { e.preventDefault(); submitName(); }}>
        <label class="label" for="setup-name-draft">{mode === "add" ? "Name of the new setup" : "New name"}</label>
        <input id="setup-name-draft" class="field" bind:value={nameDraft} maxlength="40" autocomplete="off" />
        <div class="row">
          <button class="solid" type="submit">{mode === "add" ? "Add setup" : "Save name"}</button>
          <button class="ghost" type="button" onclick={() => (mode = "none")}>Cancel</button>
        </div>
      </form>
    {:else}
      <div class="manage">
        <button class="textlink" onclick={onSetup}>Change this setup</button>
        <button class="textlink" onclick={() => begin("add")} disabled={asking}>Add a setup</button>
        <button class="textlink" onclick={() => begin("rename")} disabled={asking}>Rename</button>
        <button class="textlink" onclick={() => onCopySetup(currentId)} disabled={asking}>Copy this setup</button>
        <button class="textlink" onclick={() => begin("delete")} disabled={asking}>Delete</button>
      </div>
    {/if}
  </section>
</section>

<style>
  .home {
    display: flex;
    flex-direction: column;
    gap: 28px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
  }
  .about {
    min-height: 44px;
    min-width: 44px;
    background: transparent;
    border: 0;
    color: var(--dim);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
  .church {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .church h1 {
    margin: 0;
    font-size: 34px;
    line-height: 38px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .church p {
    margin: 0;
  }
  .actions {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .big {
    min-height: 72px;
    border-radius: 14px;
    border: 0;
    padding: 12px 18px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 2px;
    text-align: left;
    font: inherit;
    cursor: pointer;
  }
  .big .t {
    font-size: 20px;
    line-height: 24px;
    font-weight: 600;
  }
  .big .s {
    font-size: 14px;
    line-height: 18px;
  }
  .big.accent {
    background: var(--accent);
    color: var(--bg);
  }
  .big.outline {
    background: transparent;
    color: var(--text);
    border: 1.5px solid var(--border-strong);
  }
  .big:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .textlink {
    min-height: 44px;
    padding: 0;
    background: transparent;
    border: 0;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    text-align: left;
    text-decoration: underline;
    cursor: pointer;
  }
  .block {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-top: 1px solid var(--rule);
    padding-top: 18px;
  }
  .block h2 {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--dim);
  }
  .block h3 {
    margin: 0;
    font-size: 18px;
  }
  .block p {
    margin: 0;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
  }
  li {
    padding: 12px 0;
    border-bottom: 1px solid var(--rule);
    font-size: 16px;
  }
  li:last-child {
    border-bottom: 0;
  }
  .pastrow,
  .setuprow {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    padding: 0;
    background: transparent;
    border: 0;
    border-bottom: 1px solid var(--rule);
    color: var(--text);
    font: inherit;
    font-size: 16px;
    text-align: left;
    cursor: pointer;
  }
  .setuprow.on .rowname {
    font-weight: 600;
  }
  .manage {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
  }
  .confirm {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 8px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .solid {
    min-height: 48px;
    padding: 0 18px;
    border-radius: 12px;
    border: 0;
    background: var(--text);
    color: var(--bg);
    font: inherit;
    font-size: 16px;
    font-weight: 600;
    cursor: pointer;
  }
  .ghost {
    min-height: 48px;
    padding: 0 18px;
    border-radius: 12px;
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 16px;
    cursor: pointer;
  }
</style>
