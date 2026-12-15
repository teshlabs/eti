<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { INSTRUMENTS, type Instrument, type Moment } from "@eti/ml";
  import { openDb } from "./lib/db";
  import { MOMENT_BUTTONS } from "./lib/moments";
  import { formatDuration } from "./lib/format-recording";
  import { SEGMENT_SECONDS, clipName, createLabelStore, exportProblem, labelsToCsv, segmentCount, segmentPlan, type LabelRecord, type LabelStore } from "./lib/labels";
  import { createRecordingStore, type RecordingStore, type SessionRecord } from "./lib/recordings";
  import { GlassButton, PrimaryButton } from "./ui";

  let { onBack }: { onBack: () => void } = $props();

  const INSTRUMENT_WORDS: Record<Instrument, string> = {
    speech: "Pastor speaking",
    singing: "Singing",
    choir: "Choir",
    keys: "Keyboard",
    piano: "Piano",
    organ: "Organ",
    kit: "Drum kit",
    perc: "Percussion",
    bass: "Bass guitar",
    guitar: "Guitar",
    violin: "Violin",
    horns: "Sax or trumpet",
    talking: "Talking drum",
  };

  let recordings: RecordingStore | null = null;
  let labels: LabelStore | null = null;
  let sessions = $state<SessionRecord[]>([]);
  let session = $state<SessionRecord | null>(null);
  let segment = $state(0);
  let saved = $state<LabelRecord[]>([]);
  let moment = $state<Moment | null>(null);
  let picked = $state<Instrument[]>([]);
  // Church and consent carry from one clip to the next, because they rarely change within a recording.
  let church = $state("");
  let consent = $state("");
  let audioUrl = $state("");
  let message = $state("");

  onMount(async () => {
    try {
      const db = await openDb();
      recordings = createRecordingStore(db);
      labels = createLabelStore(db);
      sessions = (await recordings.list()).filter((s) => s.samples > 0);
    } catch {
      message = "This browser cannot keep recordings on the phone.";
    }
  });
  onDestroy(() => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
  });

  const total = $derived(session ? segmentCount(session) : 0);
  const problem = $derived(moment === null ? "Pick what is happening." : exportProblem({ sessionId: "", segment: 0, moment, instruments: picked, church, consent, savedAt: 0 }));

  async function load(): Promise<void> {
    if (!session || !recordings || !labels) return;
    const existing = await labels.get(session.id, segment);
    moment = existing?.moment ?? null;
    picked = existing ? [...existing.instruments] : [];
    if (existing) {
      church = existing.church;
      consent = existing.consent;
    }
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = URL.createObjectURL(await recordings.buildPart(session.id, segmentPlan(session, segment)));
  }

  async function open(next: SessionRecord): Promise<void> {
    session = next;
    segment = 0;
    saved = (await labels?.forSession(next.id)) ?? [];
    // Start at the first segment not yet labelled.
    const first = Array.from({ length: segmentCount(next) }, (_, i) => i).find((i) => !saved.some((l) => l.segment === i));
    segment = first ?? 0;
    await load();
  }

  async function go(to: number): Promise<void> {
    if (!session || to < 0 || to >= total) return;
    segment = to;
    await load();
  }

  async function save(andNext: boolean): Promise<void> {
    if (!session || !labels || moment === null) return;
    const record: LabelRecord = { sessionId: session.id, segment, moment, instruments: [...picked], church: church.trim(), consent: consent.trim(), savedAt: Date.now() };
    await labels.put(record);
    saved = await labels.forSession(session.id);
    message = problem ? `Saved on this phone. Not ready to export: ${problem}` : "";
    if (andNext && segment + 1 < total) await go(segment + 1);
  }

  function toggle(id: Instrument): void {
    picked = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
  }

  function share(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function exportTable(): Promise<void> {
    if (!labels) return;
    const { csv, skipped } = labelsToCsv(await labels.all(), sessions);
    share(new Blob([csv], { type: "text/csv" }), "eti-clips.csv");
    message = skipped > 0 ? `${skipped} labelled clip${skipped === 1 ? "" : "s"} left out: no church or consent reference.` : "Saved the table.";
  }

  async function saveClip(): Promise<void> {
    if (!session || !recordings) return;
    share(await recordings.buildPart(session.id, segmentPlan(session, segment)), clipName(session, segment));
  }

  const doneHere = $derived(saved.some((l) => l.segment === segment));
</script>

<section class="screen k-screen">
  <header class="topbar">
    <GlassButton size="icon" label="Back" onclick={session ? () => (session = null) : onBack}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
    </GlassButton>
    <span class="small dim">Developer mode</span>
    <span class="spacer" aria-hidden="true"></span>
  </header>

  {#if !session}
    <div class="head">
      <h1 class="title">Label recordings</h1>
      <p class="lede">Listen to a recording in {SEGMENT_SECONDS}-second pieces and mark what is happening. The labels teach and check the recogniser. They stay on this phone until you save the table.</p>
    </div>
    {#if sessions.length === 0}
      <p class="dim">No recordings on this phone yet. Record a service with Developer mode on, then come back.</p>
    {/if}
    {#each sessions as s (s.id)}
      <GlassButton size="fix" onclick={() => open(s)}>
        {new Date(s.startedAt).toLocaleString()} · {formatDuration(s.samples / s.sampleRate)}
      </GlassButton>
    {/each}
    {#if sessions.length > 0}
      <GlassButton size="fix" onclick={exportTable}>Save the table of labelled clips</GlassButton>
    {/if}
  {:else}
    <div class="head">
      <h1 class="title">Clip {segment + 1} of {total}</h1>
      <p class="lede">{saved.length} of {total} labelled{doneHere ? ", this one included" : ""}.</p>
    </div>

    {#if audioUrl}
      <audio controls src={audioUrl} class="player"></audio>
    {/if}

    <section class="section">
      <h2 class="h2">What is happening?</h2>
      <div class="chip-row">
        {#each MOMENT_BUTTONS as b (b.id)}
          <button class="choice" aria-pressed={moment === b.id} onclick={() => (moment = b.id)}>{b.label}</button>
        {/each}
      </div>
    </section>

    <section class="section">
      <h2 class="h2">What can you pick out?</h2>
      <div class="chip-row">
        {#each INSTRUMENTS as id (id)}
          <button class="choice" aria-pressed={picked.includes(id)} onclick={() => toggle(id)}>{INSTRUMENT_WORDS[id]}</button>
        {/each}
      </div>
    </section>

    <section class="section">
      <label class="field"><span class="label">Church name or code</span><input bind:value={church} autocomplete="off" /></label>
      <label class="field"><span class="label">Consent reference</span><input bind:value={consent} autocomplete="off" /></label>
    </section>

    <PrimaryButton size="fix" disabled={moment === null} onclick={() => save(true)}>Save and next clip</PrimaryButton>
    <div class="pair">
      <GlassButton size="fix" disabled={segment === 0} onclick={() => go(segment - 1)}>Previous</GlassButton>
      <GlassButton size="fix" disabled={segment + 1 >= total} onclick={() => go(segment + 1)}>Skip</GlassButton>
    </div>
    <GlassButton size="fix" onclick={saveClip}>Save this clip as a WAV file</GlassButton>
    <GlassButton size="fix" onclick={exportTable}>Save the table of labelled clips</GlassButton>
  {/if}

  {#if message}<p class="notice" role="status">{message}</p>{/if}
</section>

<style>
  .spacer {
    width: 44px;
    height: 44px;
  }
  .player {
    width: 100%;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  input {
    flex: 1;
    min-width: 0;
    min-height: 40px;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    text-align: right;
    outline-offset: 2px;
  }
</style>
