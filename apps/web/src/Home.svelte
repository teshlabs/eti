<script lang="ts">
  import { Banner, Button, Dialog, Icon, IconButton, ListGroup, ListRow, Sheet, TextField } from "./ui";
  import ThemeToggle from "./ThemeToggle.svelte";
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
    storageProblem = "",
    roomLimit = "",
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
    /** The long-run note that the hall itself is the limit. Empty almost always; it needs several services to agree. */
    roomLimit?: string;
    resumable: boolean;
    batteryLow: boolean;
    /** Set when this phone would not let Etí save: said here, where a volunteer will see it, not only in Profile. */
    storageProblem?: string;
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
  // Venue first: the place is what a volunteer recognises; the setup is which arrangement of it.
  const heading = $derived(venueName || churchName);
  const subline = $derived(setupSaved ? [venueName ? churchName : "", mixerLine].filter(Boolean).join(" · ") : "Tell Etí what you have and learn the room. It takes about five minutes.");
  // The row already says "Room checked", so its note gives only what is left of the status, or "Done".
  function roomNote(line: string): string {
    const rest = line.replace(/^Room checked[,.]?\s*/i, "");
    return rest.length === 0 ? "Done" : rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  let switcher = $state(false);
  let mode = $state<"none" | "add" | "rename" | "delete">("none");
  let nameDraft = $state("");

  function begin(next: "add" | "rename" | "delete"): void {
    if (next === "delete") switcher = false;
    mode = next;
    nameDraft = next === "rename" ? (current?.name ?? "") : next === "add" ? uniqueName("New setup", setups) : "";
  }
  function submitName(): void {
    if (mode === "add") onAddSetup(nameDraft);
    else if (mode === "rename" && current) onRenameSetup(current.id, nameDraft);
    mode = "none";
    switcher = false;
  }

  const day = (ms: number): string => new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  const lastLabel = $derived(lastNotes ? `From ${day(lastNotes.startedAt)}` : "From last Sunday");
  const two = (n: number): string => String(n).padStart(2, "0");
</script>

<section class="page home">
  <div class="top">
    <span class="wordmark">Etí</span>
    <div class="top-actions">
      <!-- Once the church is set up the checklist below only says Done, so the corner keeps a
           direct way back into setup to change it or start over. -->
      {#if setupSaved}<IconButton icon="setup" label="Setup: change it or start over" onclick={onSetup} />{/if}
      <ThemeToggle />
      <IconButton icon="dots" label="About and settings" onclick={onAbout} />
    </div>
  </div>

  <header class="venue-head">
    {#if setupSaved}
      <button type="button" class="switch" onclick={() => (switcher = true)} aria-haspopup="dialog" aria-label="{heading}. Change venue or setup">
        <span class="name-row"><span class="name">{heading}</span><span class="chev-down" aria-hidden="true"><Icon name="caret" size={24} /></span></span>
      </button>
    {:else}
      <span class="kicker">{venueName ? "Venue" : "Setup"}</span>
      <h1 class="name">{heading}</h1>
    {/if}
    <p class="t-small dim">{subline}</p>
  </header>

  {#if resumable}
    <section class="resume" role="status">
      <h2 class="t-card">Pick up where you left off?</h2>
      <p class="t-small">A service was still running when Etí last stopped. Nothing was lost.</p>
      <Button variant="primary" onclick={onResume} disabled={asking}>Carry on</Button>
      <Button onclick={onFinishLeftover}>Finish and see the report</Button>
    </section>
  {/if}

  <section class="ready" aria-label="Before you start">
    <h2 class="t-label">Before you start</h2>
    <button type="button" class="check" class:done={setupSaved} onclick={onSetup}>
      <span class="tick" aria-hidden="true">{#if setupSaved}<Icon name="check" size={16} />{/if}</span>
      <span class="what">{setupSaved ? "Church set up" : "Set up your church"}</span>
      <span class="when t-small">{setupSaved ? "Done" : "About 5 minutes"}</span>
    </button>
    <button type="button" class="check" class:done={hasRoom} onclick={onSoundcheck} disabled={!setupSaved}>
      <span class="tick" aria-hidden="true">{#if hasRoom}<Icon name="check" size={16} />{/if}</span>
      <span class="what">{hasRoom ? "Room checked" : "Check the room"}</span>
      <span class="when t-small">{hasRoom ? roomNote(roomLine) : "Best before service"}</span>
    </button>
  </section>

  {#if failure}<Banner tone="danger">{failure}</Banner>{/if}
  {#if storageProblem}<Banner tone="warn">{storageProblem}</Banner>{/if}
  {#if batteryLow}<Banner tone="warn">The battery is low. Plug in before a long service if you can.</Banner>{/if}

  {#if lastNotes && lastNotes.notes.length > 0}
    <section class="notes">
      <div class="head">
        <h2 class="t-label">Before next Sunday</h2>
        <span class="t-small dim">{lastLabel}</span>
      </div>
      <ol>
        {#each lastNotes.notes as note, i (i)}
          <li class="t-body"><span class="n num" aria-hidden="true">{two(i + 1)}</span>{note}</li>
        {/each}
      </ol>
    </section>
  {/if}

  {#if roomLimit}
    <!-- Below the Sunday list and without the accent: it is a slow job for the church, not something to change at the desk. -->
    <section class="roomnote" aria-labelledby="roomnote-h">
      <h2 class="t-label" id="roomnote-h">The room itself</h2>
      <p class="t-body">{roomLimit}</p>
    </section>
  {/if}

  <div class="go">
    {#if !setupSaved}
      <Button variant="primary" size="lg" onclick={onSetup}>Set up your church</Button>
      <p class="t-small dim caption">About 5 minutes. Do this once.</p>
    {:else if !hasRoom}
      <!-- Without a room check the next thing to do is the check, so it is the solid button and listening waits below. -->
      <Button variant="primary" size="lg" onclick={onSoundcheck}>Do the room check</Button>
      <Button size="lg" onclick={onListen} disabled={asking}>{asking ? "Waiting for the microphone" : "Start listening"}</Button>
    {:else}
      <button type="button" class="start" onclick={onListen} disabled={asking} aria-busy={asking || undefined}>
        <span class="rec" aria-hidden="true"></span>{asking ? "Waiting for the microphone" : "Start listening"}
      </button>
      <p class="t-small dim caption">Put the phone where the people sit.</p>
    {/if}
  </div>
</section>

<Sheet open={switcher} label="Venue and setup" onclose={() => { switcher = false; mode = "none"; }}>
  <div class="sheet stack">
    {#if venueName && onVenues}
      <ListGroup label="Venue">
        <ListRow title={venueName} detail="Switch venue or open your profile" chevron onclick={() => { switcher = false; onVenues(); }} />
      </ListGroup>
    {/if}
    <h2 class="t-label dim">{setups.length > 1 ? "Your setups" : "Your setup"}</h2>
    <ListGroup label="Setups">
      {#each setups as s (s.id)}
        <ListRow title={s.name} detail={s.id === currentId ? "In use" : lineOf(s)} selected={s.id === currentId} chevron={s.id !== currentId} disabled={asking} onclick={() => { switcher = false; onOpenSetup(s.id); }} />
      {/each}
    </ListGroup>

    {#if mode === "add" || mode === "rename"}
      <form class="stack" onsubmit={(e) => { e.preventDefault(); submitName(); }}>
        <TextField label={mode === "add" ? "Name of the new setup" : "New name"} bind:value={nameDraft} autocomplete="off" />
        <Button variant="primary" type="submit">{mode === "add" ? "Add setup" : "Save name"}</Button>
        <Button onclick={() => (mode = "none")}>Cancel</Button>
      </form>
    {:else}
      <ListGroup label="Manage this setup">
        <ListRow title="Change this setup" chevron onclick={() => { switcher = false; onSetup(); }} />
        <ListRow title="Add a setup" disabled={asking} onclick={() => begin("add")} />
        <ListRow title="Rename" disabled={asking} onclick={() => begin("rename")} />
        <ListRow title="Copy this setup" disabled={asking} onclick={() => onCopySetup(currentId)} />
        {#if setups.length > 1}<ListRow title="Delete" tone="danger" disabled={asking} onclick={() => begin("delete")} />{/if}
      </ListGroup>
    {/if}
  </div>
</Sheet>

<Dialog open={mode === "delete" && !!current} title="Delete {current?.name ?? ''}?" onclose={() => (mode = "none")}>
  <p class="t-body dim">Its inputs, mixer, room check and past services will be gone from this phone.</p>
  {#snippet actions()}
    <Button variant="danger" onclick={() => { mode = "none"; if (current) onDeleteSetup(current.id); }}>Delete {current?.name ?? ""}</Button>
    <Button onclick={() => (mode = "none")}>Keep it</Button>
  {/snippet}
</Dialog>

<style>
  .home {
    min-height: calc(100dvh - 72px);
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: var(--s2);
  }
  .top-actions {
    display: flex;
    align-items: center;
  }
  .top-actions > :global(.ib:last-child) {
    margin-right: -10px;
  }
  .wordmark {
    font-weight: 800;
    font-size: 24px;
    letter-spacing: -0.03em;
  }
  .venue-head {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
  }
  .switch {
    display: flex;
    flex-direction: column;
    gap: 2px;
    align-items: flex-start;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
    min-height: var(--touch);
  }
  .kicker {
    font-size: 15px;
    font-weight: 500;
    color: var(--dim);
  }
  .name-row {
    display: flex;
    align-items: center;
    gap: var(--s1);
  }
  /* The venue's name is the biggest thing on Home: it is what a volunteer recognises. */
  .name {
    margin: 0;
    font-size: 36px;
    line-height: 38px;
    font-weight: 750;
    letter-spacing: -0.035em;
    overflow-wrap: anywhere;
  }
  .chev-down {
    color: var(--dim);
    display: inline-flex;
  }
  .ready {
    display: flex;
    flex-direction: column;
  }
  .ready h2 {
    margin-bottom: var(--s2);
  }
  .check {
    display: grid;
    grid-template-columns: 28px 1fr auto;
    align-items: center;
    gap: var(--s3);
    min-height: 52px;
    padding: 0;
    border: 0;
    border-top: 1px solid var(--line);
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }
  .check:last-child {
    border-bottom: 1px solid var(--line);
  }
  .check:disabled {
    cursor: default;
    opacity: 0.55;
  }
  .tick {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 2px solid var(--faint);
    display: grid;
    place-items: center;
  }
  .done .tick {
    background: var(--good);
    border-color: var(--good);
    color: var(--base);
  }
  .what {
    font-weight: 600;
  }
  .when {
    color: var(--dim);
    text-align: right;
  }
  .resume {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    background: var(--warnSoft);
    border-radius: var(--r-lg);
    padding: var(--pad);
  }
  .roomnote {
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    padding: var(--s4);
  }
  .roomnote h2 {
    margin: 0 0 var(--s2);
  }
  .roomnote p {
    margin: 0;
  }
  .notes {
    background: var(--surface);
    border-radius: var(--r-lg);
    box-shadow: var(--lift);
    padding: var(--s4) var(--s4) var(--s1);
  }
  /* The heading takes the line; when the date no longer fits beside it, it drops below. */
  .head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: 0 var(--s3);
  }
  .head h2 {
    margin: 0;
    white-space: nowrap;
  }
  ol {
    margin: var(--s2) 0 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    gap: var(--s3);
    padding: var(--s3) 0;
    border-top: 1px solid var(--line);
  }
  li:first-child {
    border-top: 0;
  }
  .n {
    flex: none;
    color: var(--dim);
    font-weight: 500;
  }
  /* What to do next sits at the bottom, under the thumb. */
  .go {
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }
  .caption {
    text-align: center;
  }
  /* Start listening is the one amber thing on Home: it is what the volunteer came to press. */
  .start {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--s3);
    width: 100%;
    min-height: 68px;
    border: 0;
    border-radius: 20px;
    background: var(--act);
    color: var(--onAct);
    font-size: 21px;
    font-weight: 750;
    letter-spacing: -0.02em;
    cursor: pointer;
  }
  .start:disabled {
    opacity: 0.6;
    cursor: progress;
  }
  .rec {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 3px solid var(--onAct);
    background: radial-gradient(circle, var(--onAct) 0 45%, transparent 46%);
  }
  .sheet {
    padding-bottom: var(--s2);
  }
</style>
