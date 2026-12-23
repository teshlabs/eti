<script lang="ts">
  import { onDestroy } from "svelte";
  import { reliabilityNote, roomFindings, type PhoneCheckResult } from "@eti/engine";
  import { startCapture, failureMessage, type LiveCapture } from "./lib/capture";
  import { runPhoneCheck, type PhoneCheckStep } from "./lib/phone-check-run";
  import { measuredRoom, roomStatus, skippedRoom, withStageCheck, type RoomRecord } from "./lib/room-store";
  import { runStageCheck, type StagePhase } from "./lib/stage-check-run";
  import { createWorkerMeasure } from "./lib/room-worker-client";
  import { runListening, runSelfPlayed, type SoundcheckOutcome, type SoundcheckProgress } from "./lib/soundcheck-flow";
  import { soundcheckWav } from "./lib/soundcheck-file";
  import { saveFile } from "./lib/share-file";
  import { clarityResult, clarityWords, savedClarity } from "./lib/speech-clarity";
  import { createSpeaker } from "./lib/speaker";
  import { TONE_PAGE_SHORT, TONE_PAGE_URL } from "./lib/tone-page";
  import { audioIoFor } from "./lib/tap-audio-io";
  import { ActionBar, Banner, Button, SectionHeader, Steps, TopBar } from "./ui";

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
  // No cable reaches from the mixer to the seats, so the usual way is a device at the desk plays the tone
  // and this phone only listens. Playing it from this phone stays as the other way, for a small room.
  let mode = $state<"self" | "listen">("listen");
  // The QR library is only needed on this screen, so it is fetched here and not with the first screen.
  let toneQr = $state<{ size: number; path: string } | null>(null);
  void import("./lib/qr").then(({ qrPath }) => (toneQr = qrPath(TONE_PAGE_URL)));

  const findings = $derived(record?.summary ? roomFindings(record.summary) : []);
  // Rooms saved before the speech test have no figure; nothing is shown for them.
  const clarity = $derived(savedClarity(record));
  const note = $derived(record?.summary ? reliabilityNote(record.summary) : "");
  const fraction = $derived(roomRun === "running" ? (progress?.fraction ?? 0) : record?.summary?.reliable ? 1 : 0);

  async function ensureCapture(): Promise<LiveCapture | null> {
    if (capture) return capture;
    try {
      capture = await startCapture();
      return capture;
    } catch (error) {
      problem = failureMessage(error);
      return null;
    }
  }

  async function checkPhone(): Promise<void> {
    problem = "";
    const c = await ensureCapture();
    if (!c) return;
    phoneStep = "listening";
    phone = await runPhoneCheck(c, audioIoFor(c, () => createSpeaker()), (step) => (phoneStep = step));
  }

  async function learnRoom(): Promise<void> {
    problem = "";
    const c = await ensureCapture();
    if (!c) return;
    roomRun = "running";
    progress = { stage: mode === "self" ? "playing" : "listening", pass: null, fraction: 0, message: mode === "self" ? "Starting the tone" : "Waiting for the tone" };
    const io = audioIoFor(c, () => createSpeaker());
    const onProgress = (p: SoundcheckProgress): void => {
      progress = p;
    };
    const outcome: SoundcheckOutcome = mode === "self" ? await runSelfPlayed(io, createWorkerMeasure(), onProgress) : await runListening(io, createWorkerMeasure(), onProgress);
    if (!outcome.ok) {
      problem = outcome.message;
      roomRun = "failed";
      return;
    }
    record = measuredRoom(outcome.summary, Date.now(), outcome.silenceDbfs, outcome.speechClarity);
    roomRun = "idle";
    onResult(record);
  }

  let stagePhase = $state<StagePhase | null>(null);
  let stageNote = $state("");

  async function checkStage(): Promise<void> {
    problem = "";
    stageNote = "";
    const c = await ensureCapture();
    if (!c) return;
    stagePhase = { kind: "steady", secondsLeft: 5 };
    const result = await runStageCheck(c, (phase) => (stagePhase = phase), record?.silenceDbfs ?? null);
    stagePhase = null;
    if (!result.playing) {
      stageNote = "The band was not playing loud enough to read. Try again in the middle of a song.";
      return;
    }
    if (result.verdict === "unclear") {
      stageNote = "The music moved too much to read. Try again during a steady part of a song.";
      return;
    }
    record = withStageCheck(record, result.paShare);
    onResult(record);
  }

  const stageShare = $derived(record?.stage?.paShare ?? null);
  const stageWord = $derived(stageShare === null ? "Optional" : stageShare >= 0.75 ? "Mostly speakers" : stageShare <= 0.4 ? "Mostly stage" : "Both");
  const stageResult = $derived(
    stageShare === null
      ? ""
      : stageShare >= 0.75
        ? `The speakers carry most of what the seats hear, about ${Math.round(stageShare * 100)}%. Turning the main down works in this room.`
        : stageShare <= 0.4
          ? `Most of what the seats hear comes straight off the stage. The speakers carry about ${Math.round(stageShare * 100)}%. When it is too loud, lower the monitors or ask the drummer to play softer before you touch the main.`
          : `The speakers carry about ${Math.round(stageShare * 100)}% of what the seats hear, and the stage the rest. Turning the main down helps, but less than the fader says.`,
  );
  const stagePrompt = $derived(
    stagePhase === null
      ? ""
      : stagePhase.kind === "steady"
        ? `Leave the main where it is. ${stagePhase.secondsLeft}`
        : stagePhase.kind === "down"
          ? `Pull the main all the way down now. ${stagePhase.secondsLeft}`
          : stagePhase.kind === "up"
            ? `Bring the main back up. ${stagePhase.mute < 3 ? `Next one in ${stagePhase.secondsLeft}` : "Listening"}`
            : "Reading",
  );

  function saveToneFile(): void {
    const { bytes } = soundcheckWav(48000);
    saveFile(new Blob([bytes as BlobPart], { type: "audio/wav" }), "eti-room-tone.wav");
  }

  function skip(): void {
    const skipped = skippedRoom();
    record = skipped;
    onResult(skipped);
    onStartListening();
  }

  onDestroy(() => capture?.stop());

  const phoneWord = $derived(phone === null ? "Not checked" : phone.passed ? "Passed" : "Needs a look");
  const stepText: Record<PhoneCheckStep, string> = { listening: "Listening for a few seconds. Hold the phone as you normally would.", playing: "Playing a quiet test sound from the phone.", done: "" };
</script>

<div class="page soundcheck">
  <TopBar onback={onBack}>
    {#snippet right()}<Steps step={3} />{/snippet}
  </TopBar>

  <header class="stack">
    <h1 class="t-title">Check the room</h1>
    <p class="t-body dim">First we check the phone, then we learn your room.</p>
  </header>

  <section class="panel block">
    <div class="line">
      <h2 class="t-card">1. Phone check</h2>
      <span class="state" class:warn={phone !== null && !phone.passed}>{phoneWord}</span>
    </div>
    <svg class="map" width="100%" viewBox="0 0 318 120" role="img" aria-label="Stand in the middle seats, two thirds of the way back, phone at head height">
      <rect x="1" y="1" width="316" height="118" rx="8" fill="none" stroke="var(--line)" />
      <rect x="99" y="8" width="120" height="16" rx="3" fill="var(--raised)" />
      <text x="159" y="20" text-anchor="middle" fill="var(--dim)" font-size="10" font-family="Bricolage Grotesque, Arial">Stage</text>
      <rect x="20" y="10" width="18" height="18" rx="2" fill="var(--track)" />
      <rect x="280" y="10" width="18" height="18" rx="2" fill="var(--track)" />
      <g fill="var(--raised)">
        <rect x="60" y="42" width="198" height="6" rx="2" /><rect x="60" y="56" width="198" height="6" rx="2" />
        <rect x="60" y="70" width="198" height="6" rx="2" /><rect x="60" y="84" width="198" height="6" rx="2" />
        <rect x="60" y="98" width="198" height="6" rx="2" />
      </g>
      <circle cx="159" cy="87" r="7" fill="var(--accent)" />
    </svg>
    <p class="t-body">Stand in the middle seats, about two thirds of the way back. Hold the phone at head height, mic facing the stage.</p>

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
      {#if phone.numbers.length > 0}
        <details class="numbers">
          <summary class="t-small">Show numbers</summary>
          <dl>
            {#each phone.numbers as n (n.label)}
              <div><dt class="t-small dim">{n.label}</dt><dd class="t-small mono">{n.value}</dd></div>
            {/each}
          </dl>
        </details>
      {/if}
    {:else if phoneStep !== "idle" && phoneStep !== "done"}
      <p class="dim" aria-live="polite">{stepText[phoneStep]}</p>
    {/if}
    <Button variant="secondary" onclick={checkPhone} disabled={phoneStep === "listening" || phoneStep === "playing"}>{phone ? "Check again" : "Check the phone"}</Button>
  </section>

  <section class="panel block">
    <div class="line">
      <h2 class="t-card">2. Learn the room</h2>
      <span class="state dim">Done in 3 passes</span>
    </div>
    {#if mode === "self"}
      <p class="dim">Plug the phone or a laptop into a spare channel. A rising tone plays through the speakers for 10 seconds, three times. It is loud: tell anyone in the hall first.</p>
    {:else}
      <p class="dim">The tone plays from a laptop or a second phone at the mixer. This phone stays in the seats and listens, with no cable. It takes about a minute: three rising tones, then a pulsing hiss that tests how clearly speech carries.</p>
      <ol class="how t-body">
        <li>On the device at the mixer, open <span class="mono">{TONE_PAGE_SHORT}</span> or scan this code.</li>
        <li>Plug that device into a spare channel, fader down.</li>
        <li>Tap Listen for the tone below, then press Play there and bring the fader up.</li>
      </ol>
      {#if toneQr}
        <svg class="qr" viewBox="-2 -2 {toneQr.size + 4} {toneQr.size + 4}" role="img" aria-label="Code that opens {TONE_PAGE_SHORT}" shape-rendering="crispEdges">
          <rect x="-2" y="-2" width={toneQr.size + 4} height={toneQr.size + 4} fill="#ffffff" />
          <path d={toneQr.path} fill="#000000" />
        </svg>
      {/if}
      <p class="t-small dim">No internet at the mixer? Send the tone to that device by WhatsApp or Bluetooth and play it like any song. It is loud: tell anyone in the hall first.</p>
      <Button variant="secondary" onclick={saveToneFile}>Send the tone file</Button>
    {/if}
    <div class="progress">
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(fraction * 100)} aria-label="Room check progress">
        <div class="barfill" style:width="{fraction * 100}%"></div>
      </div>
      <span class="t-small dim" aria-live="polite">{roomRun === "running" ? (progress?.message ?? "") : note || "Not done yet."}</span>
    </div>
    {#if problem}<Banner tone="danger">{problem}</Banner>{/if}
    <Button variant="primary" onclick={learnRoom} disabled={roomRun === "running"}>
      {roomRun === "running" ? "Working" : mode === "self" ? (record?.summary ? "Play the tone again" : "Play the tone") : "Listen for the tone"}
    </Button>
    <Button variant="quiet" onclick={() => (mode = mode === "self" ? "listen" : "self")} disabled={roomRun === "running"}>
      {mode === "self" ? "Play it from another device instead" : "Play it from this phone instead"}
    </Button>
  </section>

  {#if findings.length > 0}
    <section class="stack">
      <SectionHeader title="What it found" />
      <div class="panel found-list">
        {#each findings as f (f.id)}
          <div class="found">
            <span>{f.what}</span>
            <span class="result" class:flag={f.flag}>{f.flag ? "Check: " : ""}{f.result}</span>
          </div>
        {/each}
        {#if clarity !== null}
          <div class="found">
            <span>Speech clarity at this seat</span>
            <span class="result" class:flag={clarityWords(clarity).flag}>{clarityWords(clarity).flag ? "Check: " : ""}{clarityResult(clarity)}</span>
          </div>
        {/if}
      </div>
    </section>
  {:else if record && roomStatus(record) === "Room check skipped"}
    <p class="dim">The room check was skipped. Etí will learn the room during the service, with less accuracy at first.</p>
  {/if}

  <section class="panel block">
    <div class="line">
      <h2 class="t-card">3. Teach Etí your band</h2>
      <span class="state dim">Optional</span>
    </div>
    <p class="dim">Each part plays alone for a few seconds. Then Etí can say which part is too loud or too quiet. Without it, the band tile says Not sure.</p>
    <Button variant="secondary" onclick={onTeach}>Teach Etí your band</Button>
  </section>

  <section class="panel block">
    <div class="line">
      <h2 class="t-card">4. Stage check</h2>
      <span class="state dim">{stageWord}</span>
    </div>
    <p class="dim">Do this in rehearsal, with the band playing a song. It tells you how much of what the seats hear comes straight off the stage, from drums, amps and monitors the main fader cannot reach. You pull the main all the way down three times, for about 3 seconds each. It takes under a minute.</p>
    {#if stagePhase}
      <p class="prompt t-card" class:act={stagePhase.kind === "down"} aria-live="assertive">{stagePrompt}</p>
    {:else if stageResult}
      <p class="t-body">{stageResult}</p>
    {/if}
    {#if stageNote}<Banner tone="warn">{stageNote}</Banner>{/if}
    <Button variant="secondary" onclick={checkStage} disabled={stagePhase !== null}>{stagePhase ? "Checking" : stageShare === null ? "Start the stage check" : "Check again"}</Button>
  </section>
</div>

<ActionBar>
  <Button variant="quiet" full={false} onclick={skip}>Skip check</Button>
  <Button variant="primary" onclick={onStartListening}>Start listening</Button>
</ActionBar>

<style>
  .block { display: grid; gap: var(--s3); padding: var(--s4); }
  .line { display: flex; justify-content: space-between; align-items: baseline; gap: var(--s2); }
  .state { font-size: 14px; font-weight: 600; white-space: nowrap; }
  .state.warn { color: var(--warn); }
  .state.dim { font-weight: 400; }
  p { margin: 0; }
  .checks { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s2); }
  .checks li { display: flex; gap: var(--s3); align-items: flex-start; }
  .tick {
    flex: none; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center;
    background: var(--goodSoft); color: var(--good); font-weight: 600; font-size: 14px;
  }
  .tick.fail { background: var(--warnSoft); color: var(--warn); }
  .tick.unknown { background: var(--raised); color: var(--dim); }
  .detail { display: block; font-size: 14px; }
  .progress { display: grid; gap: var(--s2); }
  .how { margin: 0; padding-left: 1.25rem; display: grid; gap: var(--s1); }
  .mono { font-family: "Geist Mono", ui-monospace, monospace; }
  /* A scanner needs dark on light whatever the theme, so the code keeps its own black and white. */
  .qr { width: 152px; height: 152px; border-radius: 8px; justify-self: start; }
  .numbers summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; color: var(--dim); }
  .numbers dl { margin: 0; display: grid; gap: var(--s1); }
  .numbers dl div { display: flex; justify-content: space-between; gap: var(--s3); }
  .numbers dd { margin: 0; }
  .bar { height: 6px; border-radius: 3px; background: var(--track); overflow: hidden; }
  .barfill { height: 100%; background: var(--text); transition: width 200ms linear; }
  .found-list { padding: 0 var(--s4); }
  .found { display: flex; justify-content: space-between; gap: var(--s3); min-height: 48px; align-items: center; border-bottom: 1px solid var(--line); }
  .found:last-child { border-bottom: 0; }
  .result { font-weight: 600; }
  .result.flag { color: var(--warn); }
  .prompt { min-height: 48px; display: flex; align-items: center; }
  /* The one moment in the check that needs a hand on the desk. */
  .prompt.act { color: var(--accent); }
  @media (prefers-reduced-motion: reduce) { .barfill { transition: none; } }
</style>
