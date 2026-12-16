<script lang="ts">
  import { createTapCounter, tapHint } from "./lib/developer-mode";
  import Appearance from "./Appearance.svelte";
  import { describeSpeed, runSpeedTest } from "./lib/speed-test";
  import { GlassButton } from "./ui";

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
    isNative,
    updateVersion,
    nativeVersion,
    updateChecked,
    updateMessage,
    updateChecking,
    onCheckUpdate,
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
    isNative: boolean;
    updateVersion: string;
    nativeVersion: string;
    updateChecked: string;
    updateMessage: string;
    updateChecking: boolean;
    onCheckUpdate: () => void;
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

<section class="screen k-screen stack">
  <header class="topbar">
    <GlassButton size="icon" label="Back" onclick={onBack}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
    </GlassButton>
    <span class="spacer" aria-hidden="true"></span>
  </header>
  <section class="head">
    <h1 class="title">About Etí</h1>
    <p class="lede dim">
      Etí listens to the room from where the congregation sits and tells the person at the mixer what to change. Sound
      stays on this phone.
    </p>
  </section>
  <Appearance />
  <button type="button" class="g row" onclick={tapVersion} aria-label="Version {version}">
    <span class="dim">Version</span>
    <span>{version}</span>
  </button>
  {#if hint}<p class="dim small" aria-live="polite">{hint}</p>{/if}
  {#if isNative}
    <div class="g card">
      <h2>Updates</h2>
      <div class="row nobg">
        <span class="dim">Bundle</span>
        <span>{updateVersion}</span>
      </div>
      <div class="row nobg">
        <span class="dim">App</span>
        <span>{nativeVersion || "Unknown"}</span>
      </div>
      <div class="row nobg">
        <span class="dim">Last checked</span>
        <span>{updateChecked}</span>
      </div>
      {#if updateMessage}<p class="dim small" aria-live="polite">{updateMessage}</p>{/if}
      <GlassButton size="fix" onclick={onCheckUpdate} disabled={updateChecking}>{updateChecking ? "Checking" : "Check now"}</GlassButton>
    </div>
  {/if}
  <button type="button" class="g row" role="switch" aria-checked={showNumbers} onclick={() => onShowNumbers(!showNumbers)}>
    <span>Show numbers</span>
    <span class:on={showNumbers}>{showNumbers ? "On" : "Off"}</span>
  </button>
  <button type="button" class="g row" onclick={onCalibrate}>
    <span>Calibrate level readings</span>
    <span class="dim">{calibrated ? "Done" : "Not done"}</span>
  </button>
  <div class="g card">
    <h2>Help improve Etí</h2>
    <p class="dim small">
      Off unless you turn it on. When it is on, Etí keeps a few numbers about each service on this phone: the day, how
      long it ran, how much of it was in the good range, how many rings, and how many fixes helped. It never keeps
      sound, names, notes or where you are. Nothing is sent anywhere; you choose whether to share the numbers.
    </p>
    <GlassButton size="fix" onclick={() => onUsageToggle(!usageOn)}>
      <span role="switch" aria-checked={usageOn}>{usageOn ? "On. Tap to turn off" : "Off. Tap to turn on"}</span>
    </GlassButton>
    {#if usageOn}
      <p class="dim small">{usageCount === 0 ? "Nothing kept yet." : `${usageCount} ${usageCount === 1 ? "service" : "services"} kept.`}</p>
      {#if usageCount > 0}
        <GlassButton size="fix" onclick={onUsageShare}>Share the numbers</GlassButton>
        <GlassButton size="fix" onclick={onUsageDelete}>Delete the numbers</GlassButton>
      {/if}
    {/if}
    {#if usageMessage}<p aria-live="polite">{usageMessage}</p>{/if}
  </div>
  {#if developerMode}
    <div class="g card">
      <h2>Developer mode is on</h2>
      <p class="dim small">Shows tools for testing, such as recording a service. Ordinary users do not need it.</p>
      <h2>Balance advice</h2>
      <p class="dim small">Lets the taught balance of the band drive advice. Off by default: it is not accurate enough yet, so Etí says Not sure about balance.</p>
      <label class="switch-row"><input type="checkbox" checked={balanceAdvice} onchange={(e) => onBalanceAdvice(e.currentTarget.checked)} /> Use balance for advice</label>
      <h2>Speed test</h2>
      <p class="dim small">Times the measuring engine on 10 seconds of noise. The audio thread must stay under 30% of real time.</p>
      <GlassButton size="fix" onclick={speedTest} disabled={testing}>{testing ? "Running" : "Run speed test"}</GlassButton>
      {#if speed}<p aria-live="polite">{speed}</p>{/if}
      <GlassButton size="fix" onclick={onDisableDeveloper}>Turn developer mode off</GlassButton>
    </div>
  {/if}
  <div class="g card">
    <h2>What Etí cannot hear yet</h2>
    <p class="dim small">How loud each instrument is against the others (balance) is not reliable enough yet, so Etí says Not sure about it instead of guessing. Level, tone, feedback and clarity are measured from the room.</p>
  </div>
  <p class="dim small center">Etí by Tesh Labs</p>
</section>

<style>
  .stack {
    gap: 14px;
  }
  .spacer {
    width: 44px;
    height: 44px;
  }
  h2 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
  p {
    margin: 0;
  }
  .small {
    font-size: 13px;
    line-height: 18px;
  }
  .center {
    text-align: center;
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-radius: 24px;
    min-height: 60px;
    padding: 0 18px;
    font: inherit;
    color: var(--text);
    cursor: pointer;
  }
  .row span.on {
    color: var(--acc);
    font-weight: 600;
  }
  .row.nobg {
    min-height: auto;
    padding: 0;
    cursor: default;
  }
  .card {
    border-radius: 24px;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .card :global(button) {
    width: 100%;
  }
  .switch-row {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
  }
</style>

