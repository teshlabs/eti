<script lang="ts">
  import { onDestroy } from "svelte";
  import { reliabilityNote, roomFindings, type PhoneCheckResult } from "@eti/engine";
  import { startCapture, FAILURE_MESSAGES, classifyFailure, type LiveCapture } from "./lib/capture";
  import { runPhoneCheck, type PhoneCheckStep } from "./lib/phone-check-run";
  import { measuredRoom, roomStatus, skippedRoom, type RoomRecord } from "./lib/room-store";
  import { createWorkerMeasure } from "./lib/room-worker-client";
  import { runListening, runSelfPlayed, type SoundcheckOutcome, type SoundcheckProgress } from "./lib/soundcheck-flow";
  import { soundcheckWav } from "./lib/soundcheck-file";
  import { createWebAudioIo } from "./lib/web-audio-io";
  import { GlassButton, PrimaryButton, StepDots } from "./ui";

  let {
    saved,
    onResult,
    onStartListening,
    onTeach,
    onBack,
  }: {
    saved: RoomRecord | null;
    onResult: (record: RoomRecord) => void;
    onStartListening: () => void;
    /** Open "Teach Etí your band", which learns what each part sounds like in this room. */
    onTeach: () => void;
    onBack: () => void;
  } = $props();

  let capture: LiveCapture | null = null;
  let phoneStep = $state<PhoneCheckStep | "idle">("idle");
  let phone = $state<PhoneCheckResult | null>(null);
  let problem = $state("");

  let roomRun = $state<"idle" | "running" | "failed">("idle");
  let progress = $state<SoundcheckProgress | null>(null);
  // The saved result is only the starting value; after that this screen owns it.
  // svelte-ignore state_referenced_locally
  let record = $state<RoomRecord | null>(saved);
  let mode = $state<"self" | "listen">("self");

  const findings = $derived(record?.summary ? roomFindings(record.summary) : []);
  const note = $derived(record?.summary ? reliabilityNote(record.summary) : "");
  const fraction = $derived(roomRun === "running" ? (progress?.fraction ?? 0) : record?.summary?.reliable ? 1 : 0);

  async function ensureCapture(): Promise<LiveCapture | null> {
    if (capture) return capture;
    try {
      capture = await startCapture({ needsAudioGraph: true });
      return capture;
    } catch (error) {
      problem = FAILURE_MESSAGES[classifyFailure(error)];
      return null;
    }
  }

  async function checkPhone(): Promise<void> {
    problem = "";
    const c = await ensureCapture();
    if (!c) return;
    phoneStep = "listening";
    phone = await runPhoneCheck(c, createWebAudioIo(c), (step) => (phoneStep = step));
  }

  async function learnRoom(): Promise<void> {
    problem = "";
    const c = await ensureCapture();
    if (!c) return;
    roomRun = "running";
    progress = { stage: mode === "self" ? "playing" : "listening", pass: null, fraction: 0, message: mode === "self" ? "Starting the tone" : "Waiting for the tone" };
    const io = createWebAudioIo(c);
    const onProgress = (p: SoundcheckProgress): void => {
      progress = p;
    };
    const outcome: SoundcheckOutcome = mode === "self" ? await runSelfPlayed(io, createWorkerMeasure(), onProgress) : await runListening(io, createWorkerMeasure(), onProgress);
    if (!outcome.ok) {
      problem = outcome.message;
      roomRun = "failed";
      return;
    }
    record = measuredRoom(outcome.summary, Date.now(), outcome.silenceDbfs);
    roomRun = "idle";
    onResult(record);
  }

  function saveToneFile(): void {
    const { bytes } = soundcheckWav(48000);
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "audio/wav" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "eti-room-tone.wav";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function skip(): void {
    const skipped = skippedRoom();
    record = skipped;
    onResult(skipped);
    onStartListening();
  }

  onDestroy(() => capture?.stop());

  const phoneWord = $derived(phone === null ? "Not checked" : phone.passed ? "Passed" : "Needs a look");
  const stepText: Record<PhoneCheckStep, string> = { listening: "Listening for a few seconds. Hold the phone still.", playing: "Playing a quiet test sound from the phone.", done: "" };
</script>

<section class="screen k-screen">
  <header class="topbar">
    <GlassButton size="icon" label="Back" onclick={onBack}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
    </GlassButton>
    <StepDots step={3} />
    <span class="spacer" aria-hidden="true"></span>
  </header>

  <div class="head">
    <h1 class="title">Soundcheck</h1>
    <p class="lede">First we check the phone, then we learn your room.</p>
  </div>

  <section class="panel">
    <div class="line">
      <h2 class="h2 part">1. Phone check</h2>
      <span class="state" class:warn={phone !== null && !phone.passed}>{phoneWord}</span>
    </div>
    <svg width="100%" viewBox="0 0 318 120" role="img" aria-label="Stand in the middle seats, two thirds of the way back, phone at head height">
      <rect x="1" y="1" width="316" height="118" rx="8" fill="none" stroke="#3d3d37" />
      <rect x="99" y="8" width="120" height="16" rx="3" fill="#2c2c28" />
      <text x="159" y="20" text-anchor="middle" fill="#b4b1a9" font-size="10" font-family="Inter, Arial">Stage</text>
      <rect x="20" y="10" width="18" height="18" rx="2" fill="#4a4a44" />
      <rect x="280" y="10" width="18" height="18" rx="2" fill="#4a4a44" />
      <g fill="#2c2c28">
        <rect x="60" y="42" width="198" height="6" rx="2" /><rect x="60" y="56" width="198" height="6" rx="2" />
        <rect x="60" y="70" width="198" height="6" rx="2" /><rect x="60" y="84" width="198" height="6" rx="2" />
        <rect x="60" y="98" width="198" height="6" rx="2" />
      </g>
      <circle cx="159" cy="87" r="7" fill="#ff5a1f" />
    </svg>
    <p>Stand in the middle seats, about two thirds of the way back. Hold the phone at head height, mic facing the stage.</p>

    {#if phone}
      <ul class="checks">
        {#each phone.items as item (item.id)}
          <li>
            <span class="tick" class:fail={item.state === "fail"} class:unknown={item.state === "unknown"} aria-hidden="true">{item.state === "pass" ? "✓" : item.state === "fail" ? "!" : "?"}</span>
            <span>
              {item.label}
              <span class="sr-only">: {item.state === "pass" ? "yes" : item.state === "fail" ? "no" : "not sure"}</span>
              {#if item.detail}<span class="detail dim">{item.detail}</span>{/if}
            </span>
          </li>
        {/each}
      </ul>
    {:else if phoneStep !== "idle" && phoneStep !== "done"}
      <p class="dim" aria-live="polite">{stepText[phoneStep]}</p>
    {/if}
    <GlassButton size="fix" onclick={checkPhone} disabled={phoneStep === "listening" || phoneStep === "playing"}>{phone ? "Check again" : "Check the phone"}</GlassButton>
  </section>

  <section class="panel">
    <div class="line">
      <h2 class="h2 part">2. Learn the room</h2>
      <span class="state dim">Done in 3 passes</span>
    </div>
    {#if mode === "self"}
      <p class="dim">Plug the phone or a laptop into a spare channel. A rising tone plays through the speakers for 10 seconds, three times. It is loud: tell anyone in the hall first.</p>
    {:else}
      <p class="dim">Save the tone file, then play it from a laptop or another phone plugged into a spare channel. This phone stays in the seats and listens. It is loud: tell anyone in the hall first.</p>
      <GlassButton size="fix" onclick={saveToneFile}>Save the tone file</GlassButton>
    {/if}
    <div class="progress">
      <div class="bar cap" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(fraction * 100)} aria-label="Room check progress">
        <div class="barfill cap" style:width="{fraction * 100}%"></div>
      </div>
      <span class="small dim" aria-live="polite">{roomRun === "running" ? (progress?.message ?? "") : note || "Not done yet."}</span>
    </div>
    {#if problem}<p class="notice" role="alert">{problem}</p>{/if}
    <PrimaryButton size="fix" onclick={learnRoom} disabled={roomRun === "running"}>
      {roomRun === "running" ? "Working" : mode === "self" ? (record?.summary ? "Play the tone again" : "Play the tone") : "Listen for the tone"}
    </PrimaryButton>
    <button type="button" class="textlink center" onclick={() => (mode = mode === "self" ? "listen" : "self")} disabled={roomRun === "running"}>
      {mode === "self" ? "Play it from another device instead" : "Play it from this phone instead"}
    </button>
  </section>

  {#if findings.length > 0}
    <section class="section">
      <h2 class="h3 found-title">What it found</h2>
      {#each findings as f (f.id)}
        <div class="found">
          <span>{f.what}</span>
          <span class="result" class:flag={f.flag}>{f.result}</span>
        </div>
      {/each}
    </section>
  {:else if record && roomStatus(record) === "Room check skipped"}
    <p class="dim">The room check was skipped. Etí will learn the room during the service, with less accuracy at first.</p>
  {/if}

  <section class="panel">
    <div class="line">
      <h2 class="h2 part">3. Teach Etí your band</h2>
      <span class="state dim">Optional</span>
    </div>
    <p class="dim">Each part plays alone for a few seconds. Then Etí can say which part is too loud or too quiet. Without it, the band tile says Not sure.</p>
    <GlassButton size="fix" onclick={onTeach}>Teach Etí your band</GlassButton>
  </section>

  <div class="actions">
    <PrimaryButton size="fix" onclick={onStartListening}>Start listening</PrimaryButton>
    <button type="button" class="textlink skip" onclick={skip}>Can't play the tone? Skip. The app learns during service, less accurately at first.</button>
  </div>
</section>

<style>
  .line {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
  }
  .part {
    font-size: 17px;
  }
  .state {
    font-size: 14px;
    font-weight: 600;
  }
  .spacer {
    width: 44px;
    height: 44px;
  }
  .state.warn {
    color: var(--acc);
  }
  .state.dim {
    font-weight: 400;
  }
  p {
    margin: 0;
    font-size: 15px;
    line-height: 20px;
  }
  .checks {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .checks li {
    display: grid;
    grid-template-columns: 24px minmax(0, 1fr);
    gap: 8px;
    align-items: start;
    font-size: 15px;
    line-height: 20px;
  }
  .tick {
    width: 20px;
    height: 20px;
    margin-top: 0;
    border-radius: 50%;
    background: var(--text);
    color: var(--bg);
    font-size: 12px;
    font-weight: 600;
    display: grid;
    place-items: center;
  }
  .tick.fail {
    background: var(--acc);
  }
  .tick.unknown {
    background: transparent;
    border: 1.5px solid var(--dim);
    color: var(--dim);
  }
  .detail {
    display: block;
    font-size: 14px;
    margin-top: 2px;
  }
  .progress {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .bar {
    height: 8px;
    background: var(--track);
    overflow: hidden;
  }
  .barfill {
    height: 100%;
    background: var(--acc);
    transition: width 0.4s linear;
  }
  .found-title {
    margin-bottom: 6px;
  }
  .found {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    min-height: 44px;
    border-bottom: 1px solid var(--rule);
    padding: 10px 0;
    font-size: 15px;
    line-height: 20px;
  }
  .result {
    font-weight: 600;
    text-align: right;
    flex: none;
  }
  .result.flag {
    color: var(--acc);
  }
  .actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 8px;
  }
  .skip {
    font-size: 14px;
    text-align: center;
    justify-content: center;
    display: flex;
    align-items: center;
  }
</style>
