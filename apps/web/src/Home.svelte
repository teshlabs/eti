<script lang="ts">
  import { Banner, Button, Dialog, Icon, IconButton, ListGroup, ListRow, Mark, SectionHeader, TextField } from "./ui";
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

<section class="page home">
  <div class="top">
    <Mark size={32} />
    <IconButton icon="dots" label="About and settings" onclick={onAbout} />
  </div>

  <header class="church">
    {#if venueName}<p class="t-label dim">{venueName}</p>{/if}
    <h1 class="t-title">{churchName}</h1>
    <p class="t-small dim">{setupSaved ? `${mixerLine} · ${setupLine} · ${roomLine}` : "Tell Etí what you have and learn the room. It takes about five minutes."}</p>
  </header>

  {#if resumable}
    <section class="panel" role="status">
      <h2 class="t-card">Pick up where you left off?</h2>
      <p class="t-small dim">A service was still running when Etí last stopped. Nothing was lost.</p>
      <Button variant="primary" onclick={onResume} disabled={asking}>Carry on</Button>
      <Button onclick={onFinishLeftover}>Finish and see the report</Button>
    </section>
  {/if}

  <div class="stack">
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
        <Icon name="live" size={22} />
        {asking ? "Waiting for the microphone" : "Start listening"}
      </Button>
      <p class="t-small dim caption">Put the phone where the people sit.</p>
      <Button variant="quiet" size="sm" onclick={onSoundcheck}>Do the room check again</Button>
    {/if}
  </div>
  {#if failure}<Banner tone="danger">{failure}</Banner>{/if}
  {#if storageProblem}<Banner tone="warn">{storageProblem}</Banner>{/if}
  {#if batteryLow}<Banner tone="warn">The battery is low. Plug in before a long service if you can.</Banner>{/if}

  {#if lastNotes && lastNotes.notes.length > 0}
    <section class="panel">
      <div class="head">
        <h2 class="t-card">Before next Sunday</h2>
        <span class="t-small dim">{lastLabel}</span>
      </div>
      <ol>
        {#each lastNotes.notes as note, i (i)}
          <li class="t-small"><span class="n num" aria-hidden="true">{i + 1}</span>{note}</li>
        {/each}
      </ol>
    </section>
  {/if}

  <section class="stack" aria-label="Your setups">
    {#if venueName && onVenues}
      <ListGroup label="Venue">
        <button type="button" class="venue" onclick={onVenues} aria-label="Venue: {venueName}. Switch venue or open your profile">
          <span class="grow"><span class="t-small dim">Venue</span><br /><span class="vname">{venueName}</span></span>
          <Icon name="chevron" size={20} />
        </button>
      </ListGroup>
    {/if}
    <SectionHeader title={setups.length > 1 ? "Your setups" : "Your setup"} />
    <ListGroup label="Setups">
      {#each setups as s (s.id)}
        <ListRow title={s.name} detail={s.id === currentId ? "In use" : lineOf(s)} selected={s.id === currentId} chevron={s.id !== currentId} disabled={asking} onclick={() => onOpenSetup(s.id)} />
      {/each}
    </ListGroup>

    {#if mode === "add" || mode === "rename"}
      <form class="panel" onsubmit={(e) => { e.preventDefault(); submitName(); }}>
        <TextField label={mode === "add" ? "Name of the new setup" : "New name"} bind:value={nameDraft} autocomplete="off" />
        <Button variant="primary" type="submit">{mode === "add" ? "Add setup" : "Save name"}</Button>
        <Button onclick={() => (mode = "none")}>Cancel</Button>
      </form>
    {:else}
      <ListGroup label="Manage this setup">
        <ListRow title="Change this setup" chevron onclick={onSetup} />
        <ListRow title="Add a setup" disabled={asking} onclick={() => begin("add")} />
        <ListRow title="Rename" disabled={asking} onclick={() => begin("rename")} />
        <ListRow title="Copy this setup" disabled={asking} onclick={() => onCopySetup(currentId)} />
        {#if setups.length > 1}<ListRow title="Delete" tone="danger" disabled={asking} onclick={() => begin("delete")} />{/if}
      </ListGroup>
    {/if}
  </section>
</section>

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
  .church {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
  }
  .caption {
    text-align: center;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--s3);
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }
  li {
    display: flex;
    gap: var(--s3);
  }
  .n {
    width: 24px;
    height: 24px;
    flex: none;
    border-radius: var(--r-sm);
    background: var(--accentSoft);
    color: var(--accent);
    font-size: 12px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .venue {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: 64px;
    padding: var(--s2) var(--s4);
    border: 0;
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }
  .vname {
    font-weight: 600;
  }
</style>
