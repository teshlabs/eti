<script lang="ts">
  import { createTapCounter, tapHint } from "./lib/developer-mode";
  import Appearance from "./Appearance.svelte";
  import { describeSpeed, runSpeedTest } from "./lib/speed-test";

  let {
    version,
    developerMode,
    balanceAdvice,
    onBalanceAdvice,
    showNumbers,
    onShowNumbers,
    onEnableDeveloper,
    onDisableDeveloper,
    onCalibrate,
    calibrated,
    usageOn,
    usageCount,
    usageMessage,
    onUsageToggle,
    onUsageShare,
    onUsageDelete,
    onBack,
  }: {
    version: string;
    developerMode: boolean;
    balanceAdvice: boolean;
    onBalanceAdvice: (on: boolean) => void;
    showNumbers: boolean;
    onShowNumbers: (on: boolean) => void;
    onEnableDeveloper: () => void;
    onDisableDeveloper: () => void;
    onCalibrate: () => void;
    calibrated: boolean;
    usageOn: boolean;
    usageCount: number;
    usageMessage: string;
    onUsageToggle: (on: boolean) => void;
    onUsageShare: () => void;
    onUsageDelete: () => void;
    onBack: () => void;
  } = $props();

  const counter = createTapCounter();
  let hint = $state("");
  let speed = $state("");
  let testing = $state(false);

  async function speedTest(): Promise<void> {
    testing = true;
    speed = "";
    try {
      // The audio rate this phone will really use is whatever the audio system picks by default.
      const probe = new AudioContext();
      const rate = probe.sampleRate;
      await probe.close();
      speed = describeSpeed(await runSpeedTest(rate));
    } catch {
      speed = "The speed test could not run.";
    }
    testing = false;
  }

  function tapVersion(): void {
    if (developerMode) return;
    const remaining = counter.tap(Date.now());
    hint = tapHint(remaining);
    if (remaining === 0) onEnableDeveloper();
  }
</script>

<section class="stack">
  <button class="back" onclick={onBack}>Back</button>
  <h1>About Etí</h1>
  <p class="dim">
    Etí listens to the room from where the congregation sits and tells the person at the mixer what to change. Sound
    stays on this phone.
  </p>
  <Appearance />
  <button class="row" onclick={tapVersion} aria-label="Version {version}">
    <span class="dim">Version</span>
    <span>{version}</span>
  </button>
  {#if hint}<p class="dim small" aria-live="polite">{hint}</p>{/if}
  <button class="row" role="switch" aria-checked={showNumbers} onclick={() => onShowNumbers(!showNumbers)}>
    <span>Show numbers</span>
    <span class="dim">{showNumbers ? "On" : "Off"}</span>
  </button>
  <button class="row" onclick={onCalibrate}>
    <span>Calibrate level readings</span>
    <span class="dim">{calibrated ? "Done" : "Not done"}</span>
  </button>
  <div class="card">
    <h2>Help improve Etí</h2>
    <p class="dim small">
      Off unless you turn it on. When it is on, Etí keeps a few numbers about each service on this phone: the day, how
      long it ran, how much of it was in the good range, how many rings, and how many fixes helped. It never keeps
      sound, names, notes or where you are. Nothing is sent anywhere; you choose whether to share the numbers.
    </p>
    <button class="secondary" role="switch" aria-checked={usageOn} onclick={() => onUsageToggle(!usageOn)}>
      {usageOn ? "On. Tap to turn off" : "Off. Tap to turn on"}
    </button>
    {#if usageOn}
      <p class="dim small">{usageCount === 0 ? "Nothing kept yet." : `${usageCount} ${usageCount === 1 ? "service" : "services"} kept.`}</p>
      {#if usageCount > 0}
        <button class="secondary" onclick={onUsageShare}>Share the numbers</button>
        <button class="secondary" onclick={onUsageDelete}>Delete the numbers</button>
      {/if}
    {/if}
    {#if usageMessage}<p aria-live="polite">{usageMessage}</p>{/if}
  </div>
  {#if developerMode}
    <div class="card">
      <h2>Developer mode is on</h2>
      <p class="dim small">Shows tools for testing, such as recording a service. Ordinary users do not need it.</p>
      <h2>Balance advice</h2>
      <p class="dim small">Lets the taught balance of the band drive advice. Off by default: it is not accurate enough yet, so Etí says Not sure about balance.</p>
      <label class="switch-row"><input type="checkbox" checked={balanceAdvice} onchange={(e) => onBalanceAdvice(e.currentTarget.checked)} /> Use balance for advice</label>
      <h2>Speed test</h2>
      <p class="dim small">Times the measuring engine on 10 seconds of noise. The audio thread must stay under 30% of real time.</p>
      <button class="secondary" onclick={speedTest} disabled={testing}>{testing ? "Running" : "Run speed test"}</button>
      {#if speed}<p aria-live="polite">{speed}</p>{/if}
      <button class="secondary" onclick={onDisableDeveloper}>Turn developer mode off</button>
    </div>
  {/if}
  <div class="card">
    <h2>What Etí cannot hear yet</h2>
    <p class="dim small">How loud each instrument is against the others (balance) is not reliable enough yet, so Etí says Not sure about it instead of guessing. Level, tone, feedback and clarity are measured from the room.</p>
  </div>
  <p class="dim small">Etí by Tesh Labs</p>
</section>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  h1 {
    margin: 0;
    font-size: 34px;
    letter-spacing: -0.01em;
    line-height: 38px;
    font-weight: 600;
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
  button {
    font: inherit;
    cursor: pointer;
    min-height: 48px;
    color: var(--text);
  }
  .back {
    align-self: flex-start;
    background: transparent;
    border: 0;
    padding: 0 4px;
    font-weight: 600;
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: var(--panel);
    border: 0;
    border-radius: 14px;
    padding: 0 16px;
  }
  .card {
    background: var(--panel);
    border-radius: 14px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .secondary {
    border: 1.5px solid var(--border-strong);
    background: transparent;
    border-radius: 14px;
    font-weight: 600;
  }
</style>
