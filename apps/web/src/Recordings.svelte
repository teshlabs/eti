<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import type { LiveCapture } from "./lib/capture";
  import { openDb } from "./lib/db";
  import { formatDuration, formatSize, sessionSeconds } from "./lib/format-recording";
  import { startRecording, type ActiveRecording } from "./lib/recorder";
  import {
    LABELS,
    createRecordingStore,
    fileName,
    planParts,
    type RecordingLabel,
    type RecordingStore,
    type SessionRecord,
  } from "./lib/recordings";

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
      message = "This browser cannot keep recordings on the phone.";
    }
  });

  onDestroy(() => clearInterval(ticker));

  async function start(): Promise<void> {
    if (!capture || !capture.context || !capture.source || !store) return;
    message = "";
    try {
      // Ask the browser not to clear a long recording when space runs short.
      await navigator.storage?.persist?.();
      active = await startRecording({ context: capture.context, source: capture.source }, store, label);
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
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName(session, plan.part, plan.parts);
      link.click();
      // Give the browser time to start the save before the link is released.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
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

{#if capture && capture.context}
  <section class="card">
    <h2>Record this session</h2>
    {#if active}
      <p class="status">Recording {labelText(active.session.label).toLowerCase()}</p>
      <p class="dim small">{formatDuration(seconds)} so far, about {formatSize(seconds * capture.sampleRate)}. Keep this screen open and the phone awake.</p>
      <button class="secondary" onclick={stopRecording}>Stop recording</button>
    {:else}
      <label class="field">
        <span class="dim small">What is this?</span>
        <select bind:value={label}>
          {#each LABELS as option (option.value)}
            <option value={option.value}>{option.text}</option>
          {/each}
        </select>
      </label>
      <button class="secondary" onclick={start} disabled={!store}>Start recording</button>
      <p class="dim small">Saved on this phone only. Nothing is sent anywhere.</p>
    {/if}
  </section>
{/if}

{#if sessions.length > 0}
  <section class="card">
    <h2>Recordings on this phone</h2>
    {#each sessions as session (session.id)}
      {@const plans = planParts(session.samples, session.sampleRate)}
      <div class="item">
        <p class="name">{labelText(session.label)}</p>
        <p class="dim small">
          {new Date(session.startedAt).toLocaleString()} · {formatDuration(sessionSeconds(session))} · {formatSize(session.samples)}
        </p>
        {#if active?.session.id === session.id}
          <p class="dim small">Still recording.</p>
        {:else}
          {#each plans as plan, index (plan.part)}
            <button class="secondary" onclick={() => download(session, index)}>
              Save {plans.length > 1 ? `part ${plan.part} of ${plan.parts}` : "file"}
              ({formatSize(plan.endSample - plan.startSample)})
            </button>
          {/each}
          <button class="quiet" onclick={() => remove(session)}>
            {confirmDelete === session.id ? "Tap again to delete" : "Delete from this phone"}
          </button>
        {/if}
      </div>
    {/each}
    {#if spaceLeft}<p class="dim small">Room left on this phone: about {spaceLeft} of recording.</p>{/if}
  </section>
{/if}

{#if message}<p class="notice" role="alert">{message}</p>{/if}

<style>
  .card {
    background: var(--panel);
    border-radius: 14px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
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
  .status {
    font-weight: 600;
  }
  .name {
    font-weight: 600;
    font-size: 15px;
  }
  .item {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-top: 1px solid var(--rule);
    padding-top: 12px;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  select {
    min-height: 48px;
    border-radius: 12px;
    border: 1.5px solid var(--border);
    background: var(--bg);
    color: var(--text);
    font: inherit;
    padding: 0 12px;
  }
  button {
    min-height: 48px;
    border-radius: 14px;
    padding: 0 18px;
    font-weight: 600;
    cursor: pointer;
  }
  button.secondary {
    border: 1.5px solid var(--border-strong);
    background: transparent;
    color: var(--text);
  }
  button.quiet {
    border: 0;
    background: transparent;
    color: var(--dim);
    font-weight: 400;
  }
  button:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .notice {
    color: var(--accent);
    border: 1px solid var(--accent);
    border-radius: 14px;
    padding: 12px 16px;
  }
</style>
