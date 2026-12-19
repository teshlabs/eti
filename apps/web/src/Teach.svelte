<script lang="ts">
  import { onDestroy } from "svelte";
  import { teachTemplates, type BalanceGroup, type BalanceTemplates } from "@eti/engine";
  import { startCapture, failureMessage, type LiveCapture } from "./lib/capture";
  import type { MixerRecord } from "./lib/mixer-setup";
  import { teachSteps, type TeachStep } from "./lib/teach";
  import { Banner, Button, Steps, TopBar } from "./ui";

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
  // The same recordings, lightly smoothed, for the shapes the frame-by-frame balance fit uses.
  let fastSilence: number[][] = [];
  const fastTaught: Array<{ group: BalanceGroup; frames: number[][] }> = [];
  // And in sixth-octave bands, for the fine fit.
  let fineSilence: number[][] = [];
  const fineTaught: Array<{ group: BalanceGroup; frames: number[][] }> = [];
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
        problem = failureMessage(error);
        return;
      }
    }
    running = true;
    fraction = 0;
    const frames: number[][] = [];
    const fast: number[][] = [];
    const fine: number[][] = [];
    const started = Date.now();
    stopFrames = capture.onFrame((f) => {
      frames.push([...f.bands.levelsDb]);
      if (f.bands.fastLevelsDb) fast.push([...f.bands.fastLevelsDb]);
      if (f.bands.fineLevelsDb && f.bands.fineLevelsDb.length > 0) fine.push([...f.bands.fineLevelsDb]);
      fraction = Math.min(1, (Date.now() - started) / (current.seconds * 1000));
      if (fraction >= 1) {
        stopFrames?.();
        stopFrames = null;
        running = false;
        if (current.id === "silence") {
          silence = frames;
          fastSilence = fast;
          fineSilence = fine;
        } else {
          taught.push({ group: current.id, frames });
          fastTaught.push({ group: current.id, frames: fast });
          fineTaught.push({ group: current.id, frames: fine });
        }
        at += 1;
      }
    });
  }

  function skip(): void {
    if (!running) at += 1;
  }

  function save(): void {
    // Without fast frames (an older analyser) the templates simply carry no shapes and the old fit is used.
    const fast = fastSilence.length > 0 ? { silenceFrames: fastSilence, taught: fastTaught.filter((t) => t.frames.length > 0) } : undefined;
    const fine = fineSilence.length > 0 ? { silenceFrames: fineSilence, taught: fineTaught.filter((t) => t.frames.length > 0) } : undefined;
    onDone(teachTemplates(silence, taught, Date.now(), fast, fine));
  }

  onDestroy(() => {
    stopFrames?.();
    capture?.stop();
  });
</script>

<section class="page">
  <TopBar onback={onBack}>
    {#snippet right()}{#if finished}<span class="t-small dim">Done</span>{:else}<Steps step={at + 1} total={steps.length} />{/if}{/snippet}
  </TopBar>

  <header class="stack">
    <h1 class="t-title">Teach Etí your band</h1>
    <p class="t-body dim">Etí learns what each part sounds like in this room, so it can tell when one is too loud. Do it once. It stays on this phone.</p>
  </header>

  {#if saved && at === 0 && !running}
    <p class="t-small dim">This setup was taught before. Doing it again replaces it.</p>
  {/if}

  {#if step}
    <section class="panel">
      <h2 class="t-card">{step.title}</h2>
      <p class="t-body">{step.ask}</p>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(fraction * 100)} aria-label="Listening progress">
        <div class="barfill" style:transform="scaleX({fraction})"></div>
      </div>
      {#if problem}<Banner tone="danger">{problem}</Banner>{/if}
      <Button variant="primary" size="lg" onclick={record} disabled={running} loading={running}>{running ? "Listening" : "Start"}</Button>
      {#if step.optional}
        <Button onclick={skip} disabled={running}>Skip this one</Button>
      {/if}
    </section>
  {:else}
    <section class="panel">
      <h2 class="t-card">All done</h2>
      <p class="t-body">Etí heard {taught.length} {taught.length === 1 ? "part" : "parts"}. Anything you skipped, it will say Not sure about.</p>
      <Button variant="primary" size="lg" onclick={save} disabled={taught.length === 0}>Save</Button>
    </section>
  {/if}
</section>

<style>
  .bar {
    height: 6px;
    border-radius: 3px;
    background: var(--track);
    overflow: hidden;
  }
  .barfill {
    height: 100%;
    background: var(--text);
    transform-origin: left;
    transition: transform 0.1s linear;
  }
</style>
