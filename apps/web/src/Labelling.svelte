<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { INSTRUMENTS, type Instrument, type Moment } from "@eti/ml";
  import { openDb } from "./lib/db";
  import { MOMENT_BUTTONS } from "./lib/moments";
  import { formatDuration } from "./lib/format-recording";
  import { SEGMENT_SECONDS, clipName, createLabelStore, exportProblem, labelsToCsv, segmentCount, segmentPlan, type LabelRecord, type LabelStore } from "./lib/labels";
  import { createRecordingStore, type RecordingStore, type SessionRecord } from "./lib/recordings";
  import { Banner, Button, Chip, SectionHeader, TextField, TopBar } from "./ui";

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

<div class="page labelling">
  <TopBar title={session ? `Clip ${segment + 1} of ${total}` : "Label recordings"} onback={session ? () => (session = null) : onBack} />

  {#if !session}
    <p class="t-body dim">Listen to a recording in {SEGMENT_SECONDS}-second pieces and mark what is happening. The labels teach and check the recogniser. They stay on this phone until you save the table.</p>
    {#if sessions.length === 0}
      <p class="dim">No recordings on this phone yet. Record a service with Developer mode on, then come back.</p>
    {/if}
    {#each sessions as s (s.id)}
      <Button variant="secondary" onclick={() => open(s)}>
        {new Date(s.startedAt).toLocaleString()} · {formatDuration(s.samples / s.sampleRate)}
      </Button>
    {/each}
    {#if sessions.length > 0}
      <Button variant="primary" onclick={exportTable}>Save the table of labelled clips</Button>
    {/if}
  {:else}
    <p class="t-body dim">{saved.length} of {total} labelled{doneHere ? ", this one included" : ""}.</p>

    {#if audioUrl}
      <audio controls src={audioUrl} class="player"></audio>
    {/if}

    <section class="stack">
      <SectionHeader title="What is happening?" />
      <div class="chips">
        {#each MOMENT_BUTTONS as b (b.id)}
          <Chip name={b.label} selected={moment === b.id} onclick={() => (moment = b.id)} />
        {/each}
      </div>
    </section>

    <section class="stack">
      <SectionHeader title="What can you pick out?" />
      <div class="chips">
        {#each INSTRUMENTS as id (id)}
          <Chip name={INSTRUMENT_WORDS[id]} selected={picked.includes(id)} onclick={() => toggle(id)} />
        {/each}
      </div>
    </section>

    <section class="stack">
      <TextField label="Church name or code" bind:value={church} autocomplete="off" />
      <TextField label="Consent reference" bind:value={consent} autocomplete="off" />
    </section>

    <Button variant="primary" disabled={moment === null} onclick={() => save(true)}>Save and next clip</Button>
    <div class="pair">
      <Button variant="secondary" disabled={segment === 0} onclick={() => go(segment - 1)}>Previous</Button>
      <Button variant="secondary" disabled={segment + 1 >= total} onclick={() => go(segment + 1)}>Skip</Button>
    </div>
    <Button variant="secondary" onclick={saveClip}>Save this clip as a WAV file</Button>
    <Button variant="quiet" onclick={exportTable}>Save the table of labelled clips</Button>
  {/if}

  {#if message}<Banner tone="info">{message}</Banner>{/if}
</div>

<style>
  .chips { display: flex; flex-wrap: wrap; gap: var(--s2); }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s2); }
  .player { width: 100%; }
</style>
