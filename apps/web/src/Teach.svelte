<script lang="ts">
  import { onDestroy } from "svelte";
  import { teachTemplates, type BalanceGroup, type BalanceTemplates } from "@eti/engine";
  import { startCapture, FAILURE_MESSAGES, classifyFailure, type LiveCapture } from "./lib/capture";
  import type { MixerRecord } from "./lib/mixer-setup";
  import { teachSteps, type TeachStep } from "./lib/teach";

  let {
    mixer,
    saved,
    onDone,
    onBack,
  }: {
    mixer: MixerRecord;
    saved: BalanceTemplates | null;
    onDone: (templates: BalanceTemplates) => void;
    onBack: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  const steps: TeachStep[] = teachSteps(mixer);
  let at = $state(0);
  let running = $state(false);
  let fraction = $state(0);
  let problem = $state("");
  let silence: number[][] = [];
  const taught: Array<{ group: BalanceGroup; frames: number[][] }> = [];
  let capture: LiveCapture | null = null;
  let stopFrames: (() => void) | null = null;

  const step = $derived(steps[at] as TeachStep | undefined);
  const finished = $derived(at >= steps.length);

  async function record(): Promise<void> {
    const current = step;
    if (!current || running) return;
    problem = "";
    if (!capture) {
      try {
        capture = await startCapture();
      } catch (error) {
        problem = FAILURE_MESSAGES[classifyFailure(error)];
        return;
      }
    }
    running = true;
    fraction = 0;
    const frames: number[][] = [];
    const started = Date.now();
    stopFrames = capture.onFrame((f) => {
      frames.push([...f.bands.levelsDb]);
      fraction = Math.min(1, (Date.now() - started) / (current.seconds * 1000));
      if (fraction >= 1) {
        stopFrames?.();
        stopFrames = null;
        running = false;
        if (current.id === "silence") silence = frames;
        else taught.push({ group: current.id, frames });
        at += 1;
      }
    });
  }

  function skip(): void {
    if (!running) at += 1;
  }

  function save(): void {
    onDone(teachTemplates(silence, taught, Date.now()));
  }

  onDestroy(() => {
    stopFrames?.();
    capture?.stop();
  });
</script>

<section class="screen">
  <div class="topbar">
    <button class="linkbtn" onclick={onBack}>Back</button>
    <span class="topbar-note">{finished ? "Done" : `Step ${at + 1} of ${steps.length}`}</span>
  </div>

  <div class="head">
    <h1 class="title">Teach Etí your band</h1>
    <p class="lede">Etí learns what each part sounds like in this room, so it can tell when one is too loud. Do it once. It stays on this phone.</p>
  </div>

  {#if saved && at === 0 && !running}
    <p class="dim">This setup was taught before. Doing it again replaces it.</p>
  {/if}

  {#if step}
    <section class="panel">
      <h2 class="h2">{step.title}</h2>
      <p>{step.ask}</p>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(fraction * 100)} aria-label="Listening progress">
        <div class="barfill" style:width="{fraction * 100}%"></div>
      </div>
      {#if problem}<p class="notice" role="alert">{problem}</p>{/if}
      <button class="btn accent" onclick={record} disabled={running}>{running ? "Listening" : "Start"}</button>
      {#if step.optional}
        <button class="btn outline" onclick={skip} disabled={running}>Skip this one</button>
      {/if}
    </section>
  {:else}
    <section class="panel">
      <h2 class="h2">All done</h2>
      <p>Etí heard {taught.length} {taught.length === 1 ? "part" : "parts"}. Anything you skipped, it will say Not sure about.</p>
      <button class="btn accent" onclick={save} disabled={taught.length === 0}>Save</button>
    </section>
  {/if}
</section>

<style>
  .panel { display: grid; gap: 12px; padding: 16px; border: 1px solid var(--line, #3d3d37); border-radius: 10px; }
  .bar { height: 8px; border-radius: 4px; background: #2c2c28; overflow: hidden; }
  .barfill { height: 100%; background: #ff5a1f; transition: width 0.1s linear; }
  .btn { min-height: 44px; }
</style>
