<script lang="ts">
  import { createTapCounter, tapHint } from "./lib/developer-mode";
  import Appearance from "./Appearance.svelte";
  import { BUDGET, runSpeedTest } from "./lib/speed-test";
  import { drainPerHour, modelMemory, readBatteryMark, readMemory, SELF_TEST_BUDGET, writeBatteryMark } from "./lib/self-test";
  import EarTestWorker from "./ear-test-worker.ts?worker";
  import type { EarTestReply, EarTiming } from "./ear-test-worker";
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
    wrongCount = 0,
    onWrongShare = () => {},
    onWrongDelete = () => {},
    onReview = () => {},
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
    /** How many times "That's wrong" was pressed and kept on this phone. */
    wrongCount?: number;
    onWrongShare?: () => void;
    onWrongDelete?: () => void;
    /** Developer: open the review of the 57 situations and 50 problems. */
    onReview?: () => void;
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
  /** One line of the self-test: what was measured, the figure, and whether it is inside its budget (null: no budget or no figure). */
  interface Check {
    name: string;
    value: string;
    ok: boolean | null;
  }
  let checks = $state<Check[]>([]);
  let testing = $state(false);

  /** Loads and times both ears in a worker. The worker stays alive until `done` is called, so memory can be read while the models are loaded. */
  function runEars(): Promise<{ ears: EarTiming[]; done: () => void }> {
    const worker = new EarTestWorker();
    return new Promise((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<EarTestReply>) => {
        if (event.data.type === "done") resolve({ ears: event.data.ears, done: () => worker.terminate() });
        else {
          worker.terminate();
          reject(new Error(event.data.message));
        }
      };
      worker.onerror = () => {
        worker.terminate();
        reject(new Error("The ear test stopped."));
      };
      worker.postMessage({ type: "run", yamnetUrl: "/models/yamnet.onnx", secondEarUrl: "/models/mn10.onnx", runs: 15 });
    });
  }

  // The self-test measures, on this phone, what docs/plan.md section 11 budgets: the measuring
  // engine's share of real time, each recognition ear's time per window, the memory the models take,
  // and battery drain between two tests. Every figure says how it was measured.
  async function selfTest(): Promise<void> {
    testing = true;
    checks = [];
    const out: Check[] = [];
    try {
      // The audio rate this phone will really use is whatever the audio system picks by default.
      const probe = new AudioContext();
      const rate = probe.sampleRate;
      await probe.close();
      const result = await runSpeedTest(rate);
      out.push({ name: "Measuring engine", value: `${Math.round(result.cost * 1000) / 10}% of real time at ${rate} Hz (budget 30%)`, ok: result.cost < BUDGET });
    } catch {
      out.push({ name: "Measuring engine", value: "Could not run", ok: false });
    }
    checks = [...out];
    const before = await readMemory(isNative);
    try {
      const { ears, done } = await runEars();
      const after = await readMemory(isNative);
      done();
      for (const ear of ears) out.push({ name: ear.name, value: `${ear.medianMs.toFixed(1)} ms a window, median of 15; loaded in ${Math.round(ear.loadMs)} ms`, ok: null });
      const both = ears.reduce((sum, ear) => sum + ear.medianMs, 0);
      out.push({ name: "Both ears together", value: `${both.toFixed(1)} ms a window (budget ${SELF_TEST_BUDGET.earMs} ms)`, ok: both < SELF_TEST_BUDGET.earMs });
      const models = modelMemory(before, after);
      if (after) {
        const how = after.source === "process" ? "app process" : "JavaScript heap only, wasm not counted";
        out.push({ name: "Memory now", value: `${Math.round(after.megabytes)} MB (${how})`, ok: after.source === "process" ? after.megabytes < SELF_TEST_BUDGET.memoryMb : null });
      }
      out.push({ name: "Memory the models took", value: models === null ? "Not available here" : `${Math.round(models)} MB (${after?.freeMegabytes != null ? "fall in the phone's free memory" : "rise in the heap"}; budget ${SELF_TEST_BUDGET.memoryMb} MB for the app)`, ok: models === null ? null : models < SELF_TEST_BUDGET.memoryMb });
    } catch (error) {
      out.push({ name: "Recognition ears", value: error instanceof Error ? error.message : "Could not run", ok: false });
    }
    out.push(await batteryCheck());
    checks = out;
    testing = false;
  }

  async function batteryCheck(): Promise<Check> {
    const getBattery = (navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean }> }).getBattery;
    if (!getBattery) return { name: "Battery", value: "Not available here", ok: null };
    try {
      const battery = await getBattery.call(navigator);
      const now = { at: Date.now(), level: battery.level, charging: battery.charging };
      const rate = drainPerHour(readBatteryMark(localStorage), now);
      writeBatteryMark(localStorage, now);
      const level = `${Math.round(now.level * 100)}%${now.charging ? ", charging" : ""}`;
      return rate === null
        ? { name: "Battery", value: `${level}. For drain per hour, run Live unplugged for at least 10 minutes, then test again.`, ok: null }
        : { name: "Battery", value: `${level}. Used ${rate.toFixed(1)}% an hour since the last test (budget ${SELF_TEST_BUDGET.batteryPerHour}%)`, ok: rate <= SELF_TEST_BUDGET.batteryPerHour };
    } catch {
      return { name: "Battery", value: "Not available here", ok: null };
    }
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
    {#if wrongCount > 0}
      <p class="t-small dim">
        You said {wrongCount === 1 ? "one suggestion was" : `${wrongCount} suggestions were`} wrong. Etí kept its own words, your reason
        and the moment on this phone, never the sound. Sharing them is how the advice gets fixed.
      </p>
      <Button onclick={onWrongShare}>Share what was wrong</Button>
      <Button variant="danger-quiet" onclick={onWrongDelete}>Delete what was wrong</Button>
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
      <p class="t-small dim">Self-test: times the measuring engine on 10 seconds of noise and both recognition ears on this phone, reads the memory the models take, and the battery. Close other apps first.</p>
      <Button onclick={selfTest} loading={testing}>{testing ? "Running" : "Run self-test"}</Button>
      {#if checks.length > 0}
        <ListGroup label="Self-test results">
          {#each checks as c (c.name)}
            <div class="check li" aria-live="polite">
              <span class="check-name">{c.name}{#if c.ok !== null}<span class="verdict" class:bad={!c.ok}>{c.ok ? "Inside" : "Over"}</span>{/if}</span>
              <span class="t-small dim">{c.value}</span>
            </div>
          {/each}
        </ListGroup>
      {/if}
      <p class="t-small dim">Review the advice: the 57 written-down situations and the 50 problems, one at a time, with what Etí says now. Your verdicts stay on this phone until you share them.</p>
      <Button onclick={onReview}>Review the advice</Button>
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
  .check {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--s3) var(--s4);
  }
  .check-name {
    display: flex;
    justify-content: space-between;
    gap: var(--s3);
    font-weight: 500;
  }
  .verdict {
    color: var(--good);
    font-weight: 600;
  }
  .verdict.bad {
    color: var(--danger);
  }
  .center {
    text-align: center;
  }
</style>
