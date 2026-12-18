<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import type { LiveCapture } from "./lib/capture";
  import { openDb } from "./lib/db";
  import { formatDuration, formatSize, sessionSeconds } from "./lib/format-recording";
  import { startRecording, startTapRecording, type ActiveRecording } from "./lib/recorder";
  import {
    LABELS,
    createRecordingStore,
    fileName,
    planParts,
    type RecordingLabel,
    type RecordingStore,
    type SessionRecord,
  } from "./lib/recordings";
  import { browserDownload } from "./lib/report-share";
  import { nativeFiles, shareFile } from "./lib/share-file";
  import { Banner, Button } from "./ui";

  let { capture }: { capture: LiveCapture | null } = $props();

  let store = $state<RecordingStore | null>(null);
  let sessions = $state<SessionRecord[]>([]);
  let label = $state<RecordingLabel>("service");
  let active = $state<ActiveRecording | null>(null);
  let seconds = $state(0);
  let message = $state("");
  let confirmDelete = $state<string | null>(null);
  let spaceLeft = $state("");

  let ticker: ReturnType<typeof setInterval> | undefined;
  let wakeLock: WakeLockSentinel | null = null;

  async function refresh(): Promise<void> {
    if (!store) return;
    sessions = await store.list();
    const estimate = await navigator.storage?.estimate?.();
    if (estimate?.quota !== undefined && estimate.usage !== undefined) {
      // formatSize takes samples, and a sample is two bytes.
      spaceLeft = formatSize((estimate.quota - estimate.usage) / 2);
    }
  }

  onMount(async () => {
    try {
      store = createRecordingStore(await openDb());
      await refresh();
    } catch {
      message = "Etí cannot keep recordings on this phone. Free some space and try again.";
    }
  });

  onDestroy(() => clearInterval(ticker));

  async function start(): Promise<void> {
    if (!capture || !store) return;
    message = "";
    try {
      // Ask the browser not to clear a long recording when space runs short.
      await navigator.storage?.persist?.();
      // The browser keeps its audio-graph recorder; the Android app, which has no audio graph, records from the tap.
      active =
        capture.context && capture.source
          ? await startRecording({ context: capture.context, source: capture.source }, store, label)
          : await startTapRecording(capture, store, label);
      wakeLock = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
      seconds = 0;
      ticker = setInterval(() => {
        seconds = (active?.samples() ?? 0) / (capture?.sampleRate ?? 48000);
      }, 500);
    } catch {
      message = "Could not start recording.";
    }
  }

  export async function stopRecording(): Promise<void> {
    if (!active) return;
    clearInterval(ticker);
    try {
      await active.stop();
    } catch {
      message = "The end of the recording may not have been saved.";
    }
    active = null;
    await wakeLock?.release().catch(() => undefined);
    wakeLock = null;
    await refresh();
  }

  async function download(session: SessionRecord, partIndex: number): Promise<void> {
    if (!store) return;
    message = "";
    const plans = planParts(session.samples, session.sampleRate);
    const plan = plans[partIndex];
    if (!plan) return;
    try {
      const blob = await store.buildPart(session.id, plan);
      // The share sheet in the app and in Chrome (pick Google Drive to send it to the bench), a download elsewhere.
      await shareFile(blob, fileName(session, plan.part, plan.parts), "Etí recording", {
        native: nativeFiles(),
        navigator,
        download: browserDownload,
      });
    } catch {
      message = "Could not prepare that file. Try again.";
    }
  }

  async function remove(session: SessionRecord): Promise<void> {
    if (!store) return;
    if (confirmDelete !== session.id) {
      confirmDelete = session.id;
      return;
    }
    confirmDelete = null;
    await store.remove(session.id);
    await refresh();
  }

  const labelText = (value: RecordingLabel): string => LABELS.find((l) => l.value === value)?.text ?? value;
</script>

{#if capture}
  <section class="panel block">
    <h2 class="t-card">Record this session</h2>
    {#if active}
      <p class="status">Recording {labelText(active.session.label).toLowerCase()}</p>
      <p class="dim t-small">{formatDuration(seconds)} so far, about {formatSize(seconds * capture.sampleRate)}. Keep this screen open and the phone awake.</p>
      <Button variant="secondary" onclick={stopRecording}>Stop recording</Button>
    {:else}
      <label class="field">
        <span class="dim t-small">What is this?</span>
        <select bind:value={label}>
          {#each LABELS as option (option.value)}
            <option value={option.value}>{option.text}</option>
          {/each}
        </select>
      </label>
      <Button variant="primary" onclick={start} disabled={!store}>Start recording</Button>
      <p class="dim t-small">Saved on this phone only. Nothing is sent anywhere.</p>
    {/if}
  </section>
{/if}

{#if sessions.length > 0}
  <section class="panel block">
    <h2 class="t-card">Recordings on this phone</h2>
    {#each sessions as session (session.id)}
      {@const plans = planParts(session.samples, session.sampleRate)}
      <div class="item">
        <p class="name">{labelText(session.label)}</p>
        <p class="dim t-small">
          {new Date(session.startedAt).toLocaleString()} · {formatDuration(sessionSeconds(session))} · {formatSize(session.samples)}
        </p>
        {#if active?.session.id === session.id}
          <p class="dim t-small">Still recording.</p>
        {:else}
          {#each plans as plan, index (plan.part)}
            <Button variant="secondary" onclick={() => download(session, index)}>
              Share {plans.length > 1 ? `part ${plan.part} of ${plan.parts}` : "file"}
              ({formatSize(plan.endSample - plan.startSample)})
            </Button>
          {/each}
          <Button variant={confirmDelete === session.id ? "danger" : "quiet"} onclick={() => remove(session)}>
            {confirmDelete === session.id ? "Tap again to delete" : "Delete from this phone"}
          </Button>
        {/if}
      </div>
    {/each}
    {#if spaceLeft}<p class="dim t-small">Room left on this phone: about {spaceLeft} of recording.</p>{/if}
  </section>
{/if}

{#if message}<Banner tone="danger">{message}</Banner>{/if}


<style>
  .block { display: grid; gap: var(--s3); padding: var(--s4); }
  .block + .block, .block + :global(.banner) { margin-top: var(--s3); }
  h2 { margin: 0; }
  p { margin: 0; }
  .status { font-weight: 600; }
  .field { display: grid; gap: var(--s1); }
  select { min-height: 44px; border-radius: var(--r-sm); border: 1px solid var(--line); background: var(--raised); color: var(--text); padding: 0 var(--s3); font: inherit; }
  .item { display: grid; gap: var(--s2); padding: var(--s3) 0; border-top: 1px solid var(--line); }
  .name { font-weight: 600; }
</style>
