<script lang="ts">
  import { Banner, Button, Dialog, Icon, IconButton, ListGroup, ListRow, Sheet, TextField } from "./ui";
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
    <span class="brand"><Mark size={22} /><span>Etí</span></span>
    <IconButton icon="dots" label="About and settings" onclick={onAbout} />
  </div>

  <header class="venue-head">
    {#if setupSaved}
      <button type="button" class="switch" onclick={() => (switcher = true)} aria-haspopup="dialog" aria-label="{heading}. Change venue or setup">
        <span class="t-label dim">{venueName ? "Venue" : "Setup"}</span>
        <span class="name-row"><span class="t-brand name">{heading}</span><span class="chev-down" aria-hidden="true"><Icon name="caret" size={24} /></span></span>
      </button>
    {:else}
      <span class="t-label dim">{venueName ? "Venue" : "Setup"}</span>
      <h1 class="t-brand name">{heading}</h1>
    {/if}
    <p class="t-small dim">{subline}</p>
  </header>

  {#if resumable}
    <section class="resume" role="status">
      <h2 class="t-card">Pick up where you left off?</h2>
      <p class="t-small dim">A service was still running when Etí last stopped. Nothing was lost.</p>
      <Button variant="primary" onclick={onResume} disabled={asking}>Carry on</Button>
      <Button onclick={onFinishLeftover}>Finish and see the report</Button>
    </section>
  {/if}

  <div class="stack start">
    <p class="ready t-small" class:ok={setupSaved && hasRoom}>
      <span class="dot" aria-hidden="true"></span>{!setupSaved ? "Not set up yet" : !hasRoom ? "Room not checked yet" : "Ready to listen"}
    </p>
    {#if !setupSaved}
      <Button variant="primary" size="lg" onclick={onSetup}>Set up your church</Button>
      <p class="t-small dim caption">About 5 minutes. Do this once.</p>
    {:else if !hasRoom}
      <!-- Without a room check the next thing to do is the check, so it carries the accent. -->
      <Button variant="primary" size="lg" onclick={onSoundcheck}>Do the room check</Button>
      <p class="t-small dim caption">About 5 minutes. Best before service.</p>
      <Button size="lg" onclick={onListen} disabled={asking}>{asking ? "Waiting for the microphone" : "Start listening"}</Button>
    {:else}
      <Button variant="primary" size="lg" onclick={onListen} disabled={asking} loading={asking}>
        {asking ? "Waiting for the microphone" : "Start listening"}
      </Button>
      <p class="t-small dim caption">Put the phone where the people sit.</p>
      <div class="room">
        <span class="t-small dim">{roomLine}</span>
        <button type="button" class="link t-small" onclick={onSoundcheck}>Check the room again</button>
      </div>
    {/if}
  </div>
  {#if failure}<Banner tone="danger">{failure}</Banner>{/if}
  {#if storageProblem}<Banner tone="warn">{storageProblem}</Banner>{/if}
  {#if batteryLow}<Banner tone="warn">The battery is low. Plug in before a long service if you can.</Banner>{/if}

  {#if lastNotes && lastNotes.notes.length > 0}
    <section class="notes">
      <div class="head">
        <h2 class="t-card">Before next Sunday</h2>
        <span class="t-small dim">{lastLabel}</span>
      </div>
      <ol>
        {#each lastNotes.notes as note, i (i)}
          <li class="t-body"><span class="n num" aria-hidden="true">{two(i + 1)}</span>{note}</li>
        {/each}
      </ol>
    </section>
  {/if}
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
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: var(--s2);
  }
  .top :global(.ib) {
    margin-right: -10px;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    font-size: 17px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  .venue-head {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
  }
  .switch {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    align-items: flex-start;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
    min-height: var(--touch);
  }
  .name-row {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }
  .name {
    overflow-wrap: anywhere;
  }
  .chev-down {
    color: var(--dim);
    display: inline-flex;
  }
  /* What to do next sits on one panel: a status line, then the buttons. */
  .start {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--lift);
    padding: var(--pad);
  }
  .ready {
    margin: 0 0 var(--s1);
    display: flex;
    align-items: center;
    gap: var(--s2);
    color: var(--dim);
    font-weight: 500;
  }
  .ready .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--warn);
  }
  .ready.ok .dot {
    background: var(--good);
  }
  .caption {
    text-align: center;
  }
  .room {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: var(--s3);
    border-top: 1px solid var(--line);
    padding-top: var(--s2);
  }
  .link {
    white-space: nowrap;
    min-height: var(--touch);
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .resume {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
    background: var(--warnSoft);
    border-radius: var(--r-lg);
    padding: var(--pad);
  }
  .notes {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--lift);
    padding: var(--pad) var(--pad) var(--s2);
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
  .sheet {
    padding-bottom: var(--s2);
  }
</style>
