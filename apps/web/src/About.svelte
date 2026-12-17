<script lang="ts">
  import { createTapCounter, tapHint } from "./lib/developer-mode";
  import Appearance from "./Appearance.svelte";
  import { describeSpeed, runSpeedTest } from "./lib/speed-test";
  import { Button, ListGroup, ListRow, SectionHeader, Toggle, TopBar } from "./ui";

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

<section class="page about">
  <TopBar title="About" onback={onBack} />
  <header class="stack">
    <h1 class="t-title">About Etí</h1>
    <p class="t-body dim">
      Etí listens to the room from where the congregation sits and tells the person at the mixer what to change. Sound
      stays on this phone.
    </p>
  </header>
  <Appearance />

  <section class="stack">
    <SectionHeader title="This phone" />
    <ListGroup label="This phone">
      <ListRow title="Version" value={version} onclick={tapVersion} />
      <Toggle label="Show numbers" detail="Levels and bands, for those who want them" checked={showNumbers} onchange={onShowNumbers} />
      <ListRow title="Calibrate level readings" value={calibrated ? "Done" : "Not done"} chevron onclick={onCalibrate} />
    </ListGroup>
    {#if hint}<p class="t-small dim" aria-live="polite">{hint}</p>{/if}
  </section>

  {#if isNative}
    <section class="stack">
      <SectionHeader title="Updates" />
      <ListGroup label="Updates">
        <ListRow title="Bundle" value={updateVersion} />
        <ListRow title="App" value={nativeVersion || "Unknown"} />
        <ListRow title="Last checked" value={updateChecked} />
      </ListGroup>
      {#if updateMessage}<p class="t-small dim" aria-live="polite">{updateMessage}</p>{/if}
      <Button onclick={onCheckUpdate} loading={updateChecking} disabled={updateChecking}>{updateChecking ? "Checking" : "Check now"}</Button>
    </section>
  {/if}

  <section class="stack">
    <SectionHeader title="Help improve Etí" />
    <p class="t-small dim">
      Off unless you turn it on. When it is on, Etí keeps a few numbers about each service on this phone: the day, how
      long it ran, how much of it was in the good range, how many rings, and how many fixes helped. It never keeps
      sound, names, notes or where you are. Nothing is sent anywhere; you choose whether to share the numbers.
    </p>
    <ListGroup label="Help improve Etí">
      <Toggle label="Keep service numbers" detail={usageOn ? (usageCount === 0 ? "Nothing kept yet." : `${usageCount} ${usageCount === 1 ? "service" : "services"} kept.`) : undefined} checked={usageOn} onchange={onUsageToggle} />
    </ListGroup>
    {#if usageOn && usageCount > 0}
      <Button onclick={onUsageShare}>Share the numbers</Button>
      <Button variant="danger" onclick={onUsageDelete}>Delete the numbers</Button>
    {/if}
    {#if usageMessage}<p class="t-small" aria-live="polite">{usageMessage}</p>{/if}
  </section>

  {#if developerMode}
    <section class="stack">
      <SectionHeader title="Developer mode is on" />
      <p class="t-small dim">Shows tools for testing, such as recording a service. Ordinary users do not need it.</p>
      <ListGroup label="Developer">
        <Toggle label="Use balance for advice" detail="Lets the taught balance of the band drive advice. Off by default: it is not accurate enough yet, so Etí says Not sure about balance." checked={balanceAdvice} onchange={onBalanceAdvice} />
      </ListGroup>
      <p class="t-small dim">Speed test: times the measuring engine on 10 seconds of noise. The audio thread must stay under 30% of real time.</p>
      <Button onclick={speedTest} loading={testing}>{testing ? "Running" : "Run speed test"}</Button>
      {#if speed}<p class="t-small" aria-live="polite">{speed}</p>{/if}
      <Button onclick={onDisableDeveloper}>Turn developer mode off</Button>
    </section>
  {/if}

  <section class="stack">
    <SectionHeader title="What Etí cannot hear yet" />
    <p class="t-small dim">How loud each instrument is against the others (balance) is not reliable enough yet, so Etí says Not sure about it instead of guessing. Level, tone, feedback and clarity are measured from the room.</p>
  </section>
  <p class="t-small dim center">Etí by Tesh Labs</p>
</section>

<style>
  .center {
    text-align: center;
  }
</style>
