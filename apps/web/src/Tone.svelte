<script lang="ts">
  import { onDestroy } from "svelte";
  import { LEAD_SECONDS, soundcheckLength, soundcheckSignal, toneFile } from "./lib/soundcheck-flow";
  import { soundcheckWav } from "./lib/soundcheck-file";
  import { saveFile } from "./lib/share-file";
  import { toneProgress, type ToneProgress } from "./lib/tone-page";
  import { Banner, Button } from "./ui";

  /**
   * The room tone page, opened on the laptop or second phone at the mixer. It plays the three passes
   * the phone in the seats is listening for. It never listens itself and keeps nothing.
   */

  let phase = $state<"idle" | "playing" | "done" | "failed">("idle");
  let at = $state<ToneProgress>({ pass: null, speechTest: false, fraction: 0, done: false });
  let context: AudioContext | null = null;
  let source: AudioBufferSourceNode | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  function stop(): void {
    if (timer) clearInterval(timer);
    timer = null;
    try {
      source?.stop();
    } catch {
      // Already stopped.
    }
    source = null;
    void context?.close();
    context = null;
  }

  async function play(): Promise<void> {
    stop();
    try {
      // Made at this device's own rate, so it is the same sound the listening phone expects whatever rate either runs at.
      context = new AudioContext();
      await context.resume();
      const { sweep } = soundcheckSignal(context.sampleRate);
      const { signal, clarityStartSeconds } = toneFile(context.sampleRate);
      const { periodSeconds } = soundcheckLength(sweep);
      const layout = {
        leadSeconds: LEAD_SECONDS,
        sweepSeconds: sweep.spec.durationSeconds,
        periodSeconds,
        totalSeconds: signal.length / context.sampleRate,
        speechTestStartSeconds: clarityStartSeconds,
      };
      const buffer = context.createBuffer(1, signal.length, context.sampleRate);
      buffer.copyToChannel(signal as Float32Array<ArrayBuffer>, 0);
      const node = context.createBufferSource();
      node.buffer = buffer;
      node.connect(context.destination);
      const startedAt = context.currentTime + 0.05;
      node.start(startedAt);
      node.onended = () => {
        if (source !== node) return;
        stop();
        at = { pass: null, speechTest: false, fraction: 1, done: true };
        phase = "done";
      };
      source = node;
      phase = "playing";
      const ctx = context;
      timer = setInterval(() => {
        at = toneProgress(Math.max(0, ctx.currentTime - startedAt), layout);
      }, 200);
    } catch {
      stop();
      phase = "failed";
    }
  }

  function halt(): void {
    stop();
    phase = "idle";
    at = { pass: null, speechTest: false, fraction: 0, done: false };
  }

  function saveToneFile(): void {
    const { bytes } = soundcheckWav(48000);
    saveFile(new Blob([bytes as BlobPart], { type: "audio/wav" }), "eti-room-tone.wav");
  }

  onDestroy(stop);

  const status = $derived(
    phase === "playing" ? (at.pass ? `Pass ${at.pass} of 3` : at.speechTest ? "Speech test" : at.fraction < 0.05 ? "Starting" : "Gap between passes") : phase === "done" ? "Done. The phone in the seats works out the room now." : "",
  );
</script>

<main class="page tone">
  <p class="eyebrow t-small">ETÍ · ROOM TONE</p>
  <h1 class="t-title">Play the room tone</h1>

  <ol class="steps t-body">
    <li>Plug this laptop or phone into a spare channel on the mixer, fader down.</li>
    <li>On the phone in the seats, open Check the room and tap <strong>Listen for the tone</strong>.</li>
    <li>Press Play here, then bring the fader up until the tone is clearly louder than the room.</li>
  </ol>

  <Banner tone="warn">The tone is loud. Tell anyone in the hall first.</Banner>

  <div class="progress">
    <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(at.fraction * 100)} aria-label="Tone progress">
      <div class="fill" style:width="{at.fraction * 100}%"></div>
    </div>
    <span class="t-small dim" aria-live="polite">{status || "About a minute: three rising tones, then a pulsing hiss that tests speech."}</span>
  </div>

  {#if phase === "failed"}<Banner tone="danger">This browser could not play sound. Try Chrome, or save the sound file below.</Banner>{/if}

  {#if phase === "playing"}
    <Button variant="secondary" size="lg" onclick={halt}>Stop</Button>
  {:else}
    <Button variant="act" size="lg" onclick={play}>{phase === "done" ? "Play again" : "Play"}</Button>
  {/if}

  <div class="offline">
    <p class="t-small dim">No internet at the desk later? Save the tone now and play it like any song.</p>
    <Button variant="quiet" onclick={saveToneFile}>Save as a sound file</Button>
  </div>
</main>

<style>
  .tone {
    max-width: 30rem;
    margin: 0 auto;
    padding: max(32px, env(safe-area-inset-top)) 24px 40px;
    display: flex;
    flex-direction: column;
    gap: 24px;
  }
  .eyebrow {
    margin: 0;
    font-family: "Geist Mono", ui-monospace, monospace;
    letter-spacing: 0.08em;
    color: var(--dim);
  }
  h1 {
    margin: 0;
  }
  .steps {
    margin: 0;
    padding-left: 1.25rem;
    display: grid;
    gap: 8px;
  }
  .progress {
    display: grid;
    gap: 8px;
  }
  .bar {
    height: 8px;
    border-radius: 4px;
    background: var(--track);
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: var(--accent);
    transition: width 200ms linear;
  }
  .offline {
    display: grid;
    gap: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
  }
  .offline p {
    margin: 8px 0 0;
  }
  @media (prefers-reduced-motion: reduce) {
    .fill {
      transition: none;
    }
  }
</style>
