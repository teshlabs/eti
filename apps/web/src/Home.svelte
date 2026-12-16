<script lang="ts">
  import { GlassButton, PrimaryButton } from "./ui";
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
    lastNotes,
    resumable,
    batteryLow,
    onSoundcheck,
    onListen,
    onResume,
    onFinishLeftover,
    onSetup,
    onAbout,
    onOpenSetup,
    onAddSetup,
    onRenameSetup,
    onCopySetup,
    onDeleteSetup,
    venueName = "",
    onVenues,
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
    lastNotes: { startedAt: number; notes: string[] } | null;
    resumable: boolean;
    batteryLow: boolean;
    onSoundcheck: () => void;
    onListen: () => void;
    onResume: () => void;
    onFinishLeftover: () => void;
    onSetup: () => void;
    onAbout: () => void;
    onOpenSetup: (id: string) => void;
    onAddSetup: (name: string) => void;
    onRenameSetup: (id: string, name: string) => void;
    onCopySetup: (id: string) => void;
    onDeleteSetup: (id: string) => void;
    /** The venue the setups belong to. Empty hides the line, for a phone that has not loaded one. */
    venueName?: string;
    onVenues?: () => void;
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
  const lastLabel = $derived(lastNotes ? `From ${day(lastNotes.startedAt)}` : "From last Sunday");
</script>

<section class="home k-screen">
  <div class="top">
    <span class="mark" aria-hidden="true">
      <svg width="22" height="22" viewBox="96 96 320 320" role="img" aria-label="Etí" fill="none" stroke="currentColor" stroke-width="28" stroke-linecap="round">
        <path d="M176 360V188a80 80 0 0 1 160 0v28" />
        <path d="M336 216c0 56-40 64-40 112a56 56 0 0 1-56 56" />
        <path d="M256 188v68" />
      </svg>
    </span>
    <GlassButton size="icon" label="About and settings" onclick={onAbout}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
    </GlassButton>
  </div>

  <section class="church">
    <span class="greeting dim">Good evening, Daniel</span>
    <h1>{churchName}</h1>
    <p class="dim small">{setupSaved ? `${mixerLine} · ${setupLine} · ${roomLine}` : "Tell Etí what you have and learn the room. It takes about five minutes."}</p>
  </section>

  {#if resumable}
    <section class="g cap resume" role="status">
      <h2>Pick up where you left off?</h2>
      <p class="dim">A service was still running when Etí last stopped. Nothing was lost.</p>
      <div class="row">
        <PrimaryButton size="fix" onclick={onResume} disabled={asking}>Carry on</PrimaryButton>
        <GlassButton size="fix" onclick={onFinishLeftover}>Finish and see the report</GlassButton>
      </div>
    </section>
  {/if}

  <div class="actions">
    {#if !setupSaved}
      <PrimaryButton size="start" onclick={onSetup}>Set up your church</PrimaryButton>
      <p class="caption dim">About 5 minutes. Do this once.</p>
    {:else if !hasRoom}
      <!-- Without a room check the next thing to do is the check, so it carries the accent. -->
      <PrimaryButton size="start" onclick={onSoundcheck}>Do the room check</PrimaryButton>
      <p class="caption dim">About 5 minutes. Best before service.</p>
      <GlassButton size="fix" onclick={onListen} disabled={asking}>{asking ? "Waiting for the microphone" : "Start listening"}</GlassButton>
    {:else}
      <PrimaryButton size="start" onclick={onListen} disabled={asking}>
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h3l3-7 4 14 3-9 2 2h3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        {asking ? "Waiting for the microphone" : "Start listening"}
      </PrimaryButton>
      <p class="caption dim">Put the phone where the people sit.</p>
      <button type="button" class="textlink center" onclick={onSoundcheck}>Do the room check again</button>
    {/if}
  </div>
  {#if failure}<p class="notice" role="alert">{failure}</p>{/if}
  {#if batteryLow}<p class="dim small" role="status">The battery is low. Plug in before a long service if you can.</p>{/if}

  {#if lastNotes && lastNotes.notes.length > 0}
    <section class="g cap sunday">
      <div class="sunday-head">
        <h2>Before next Sunday</h2>
        <span class="small dim">{lastLabel}</span>
      </div>
      <ol>
        {#each lastNotes.notes as note, i (i)}
          <li><span class="num" aria-hidden="true">{i + 1}</span>{note}</li>
        {/each}
      </ol>
    </section>
  {/if}

  <section class="block" aria-label="Your setups">
    {#if venueName && onVenues}
      <button type="button" class="g cap setuprow" onclick={onVenues} aria-label="Venue: {venueName}. Switch venue or open your profile">
        <span class="rowname"><span class="dim small">Venue</span><span class="name">{venueName}</span></span>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
      </button>
    {/if}
    <h2 class="label">{setups.length > 1 ? "Your setups" : "Your setup"}</h2>
    {#each setups as s (s.id)}
      <button type="button" class="g cap setuprow" class:on={s.id === currentId} aria-current={s.id === currentId ? "true" : undefined} onclick={() => onOpenSetup(s.id)} disabled={asking}>
        <span class="rowname">
          <span class="name">{s.name}</span>
          <span class="dim small">{s.id === currentId ? "In use" : lineOf(s)}</span>
        </span>
        {#if s.id === currentId}
          <span class="dot" aria-hidden="true"></span>
        {:else}
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
        {/if}
      </button>
    {/each}

    {#if mode === "delete" && current}
      <div class="confirm" role="alertdialog" aria-label="Delete {current.name}">
        <h3>Delete {current.name}?</h3>
        <p class="dim">Its inputs, mixer, room check and past services will be gone from this phone.</p>
        <div class="row">
          <PrimaryButton size="fix" onclick={() => { mode = "none"; onDeleteSetup(current.id); }}>Delete {current.name}</PrimaryButton>
          <GlassButton size="fix" onclick={() => (mode = "none")}>Keep it</GlassButton>
        </div>
      </div>
    {:else if mode === "add" || mode === "rename"}
      <form class="confirm" onsubmit={(e) => { e.preventDefault(); submitName(); }}>
        <label class="label" for="setup-name-draft">{mode === "add" ? "Name of the new setup" : "New name"}</label>
        <input id="setup-name-draft" class="field" bind:value={nameDraft} maxlength="40" autocomplete="off" />
        <div class="row">
          <PrimaryButton size="fix">{mode === "add" ? "Add setup" : "Save name"}</PrimaryButton>
          <GlassButton size="fix" onclick={() => (mode = "none")}>Cancel</GlassButton>
        </div>
      </form>
    {:else}
      <div class="manage">
        <button type="button" class="textlink" onclick={onSetup}>Change this setup</button>
        <button type="button" class="textlink" onclick={() => begin("add")} disabled={asking}>Add a setup</button>
        <button type="button" class="textlink" onclick={() => begin("rename")} disabled={asking}>Rename</button>
        <button type="button" class="textlink" onclick={() => onCopySetup(currentId)} disabled={asking}>Copy this setup</button>
        {#if setups.length > 1}<button type="button" class="textlink" onclick={() => begin("delete")} disabled={asking}>Delete</button>{/if}
      </div>
    {/if}
  </section>
</section>

<style>
  .home {
    display: flex;
    flex-direction: column;
    gap: 22px;
    padding: 0 16px 24px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 16px;
  }
  .mark {
    width: 30px;
    height: 30px;
    border-radius: 9px;
    background: var(--brand-tile);
    color: var(--brand-mark);
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .church {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .greeting {
    font-size: 15px;
  }
  .church h1 {
    margin: 0;
    font-size: 36px;
    line-height: 1.1;
    font-weight: 700;
    letter-spacing: -0.03em;
  }
  .church p {
    margin: 0;
    font-size: 14px;
  }
  .actions {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .caption {
    margin: 0;
    text-align: center;
    font-size: 13px;
  }
  .textlink.center {
    align-self: center;
  }
  .textlink {
    min-height: 44px;
    padding: 0;
    background: transparent;
    border: 0;
    color: var(--text);
    font: inherit;
    letter-spacing: inherit;
    font-size: 15px;
    text-align: left;
    text-decoration: underline;
    cursor: pointer;
  }
  .textlink:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .resume,
  .sunday {
    border-radius: 24px;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .resume h2,
  .sunday h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 700;
  }
  .resume p {
    margin: 0;
  }
  .sunday-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
  }
  .sunday ol {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .sunday li {
    display: flex;
    gap: 10px;
    font-size: 15px;
    line-height: 1.35;
  }
  .sunday .num {
    width: 24px;
    height: 24px;
    flex: none;
    border-radius: 50%;
    background: var(--accSoft);
    color: var(--acc);
    font-size: 12px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .block {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .block .label {
    margin: 0;
    padding: 0 6px;
  }
  .setuprow {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    min-height: 60px;
    padding: 0 16px;
    border-radius: 22px;
    color: var(--text);
    font: inherit;
    letter-spacing: inherit;
    text-align: left;
    cursor: pointer;
  }
  .setuprow:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .rowname {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1px;
    min-width: 0;
  }
  .name {
    font-size: 15px;
    font-weight: 600;
  }
  .setuprow.on .name {
    font-weight: 600;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--acc);
    flex: none;
  }
  .manage {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
    padding: 4px 6px 0;
  }
  .confirm {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 8px 6px 0;
  }
  .confirm h3 {
    margin: 0;
    font-size: 18px;
  }
  .confirm p {
    margin: 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .row > :global(*) {
    flex: 1;
  }
  .notice {
    margin: 0;
    border: 1px solid var(--acc);
    border-radius: 14px;
    padding: 12px 16px;
    color: var(--acc);
  }
  .field {
    min-height: 48px;
    border-radius: 12px;
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 16px;
    padding: 0 14px;
  }
  .label {
    font-size: 13px;
    font-weight: 500;
    color: var(--dim);
  }
</style>
