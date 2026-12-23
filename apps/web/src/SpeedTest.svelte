<script lang="ts">
  import Button from "./ui/Button.svelte";
  import SpeedWorker from "./speed-test-worker.ts?worker";
  import type { SpeedModel, SpeedResult } from "./speed-test-worker";
  import { resolveTheme } from "./theme/tokens";

  /**
   * The hidden route #/speed-test: times the candidate splitters on the phone it is opened on, so the choice of
   * splitter rests on a real phone and not on a bench machine. It only appears on a preview, is never part of
   * the native app (see main.ts), and sends nothing anywhere: the results stay on the screen.
   */
  $effect(() => {
    document.documentElement.dataset["theme"] = resolveTheme("Dark", false);
  });

  // The budget from the plan: one update of the last few seconds in under a second.
  const BUDGET_MS = 1000;
  const models: SpeedModel[] = [
    // Spleeter's full-size network, one part, on 5.9 s of sound at 44.1 kHz; four parts make one update.
    { name: "Full splitter", url: "/speed/full-part.onnx", input: "mag", shape: [1, 2, 256, 1024], runs: 5, partsPerUpdate: 4 },
    // Our own light splitter at two widths, every part at once, on 5 s of sound at 16 kHz.
    { name: "Light splitter", url: "/speed/light.onnx", input: "logmel", shape: [1, 96, 313], runs: 9, partsPerUpdate: 1 },
    { name: "Light splitter, wider", url: "/speed/light-wide.onnx", input: "logmel", shape: [1, 96, 313], runs: 9, partsPerUpdate: 1 },
  ];

  let phase = $state<"ready" | "running" | "done" | "failed">("ready");
  let progress = $state("");
  let results = $state<SpeedResult[]>([]);
  let failure = $state("");
  const device = phoneName();

  function phoneName(): string {
    const ua = navigator.userAgent;
    const android = /Android [\d.]+; ([^;)]+)/.exec(ua);
    return android?.[1] && android[1] !== "K" ? android[1] : ua.includes("iPhone") ? "iPhone" : "this phone";
  }

  function start() {
    phase = "running";
    results = [];
    const worker = new SpeedWorker();
    worker.onmessage = (event: MessageEvent) => {
      const m = event.data as { type: string; result?: SpeedResult; name?: string; done?: number; of?: number; message?: string };
      if (m.type === "progress") progress = `${m.name}: run ${m.done} of ${m.of}`;
      if (m.type === "result" && m.result) results = [...results, m.result];
      if (m.type === "done") {
        phase = "done";
        worker.terminate();
      }
      if (m.type === "error") {
        phase = "failed";
        failure = m.message ?? "The test stopped.";
        worker.terminate();
      }
    };
    worker.postMessage({ models });
  }

  const cores = navigator.hardwareConcurrency;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
</script>

<main class="page">
  <header class="stack">
    <h1 class="t-title">Speed test</h1>
    <p class="t-body">Times three ways of splitting the sound on {device}. It takes about a minute and downloads about 29 MB. Keep the screen on until it finishes, then send a screenshot.</p>
  </header>

  {#if phase === "ready" || phase === "failed"}
    <Button variant="primary" size="lg" onclick={start}>Start the test</Button>
  {/if}
  {#if phase === "running"}
    <p class="t-body dim">{progress || "Loading the first splitter"}</p>
  {/if}
  {#if phase === "failed"}
    <p class="t-body">{failure}</p>
  {/if}

  {#if results.length}
    <table class="mono">
      <thead>
        <tr><th>Splitter</th><th>One update</th><th>Under 1 s</th></tr>
      </thead>
      <tbody>
        {#each results as r (r.name)}
          <tr>
            <td>{r.name}</td>
            <td class="num">{(r.updateMs / 1000).toFixed(2)} s</td>
            <td>{r.updateMs < BUDGET_MS ? "yes" : "no"}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="t-small dim mono">
      {#each results as r (r.name)}
        {r.name}: {(r.bytes / 1e6).toFixed(1)} MB, load {Math.round(r.loadMs)} ms, first run {Math.round(r.firstMs)} ms, per run {Math.round(r.medianMs)} ms<br />
      {/each}
      {device}, {cores ?? "?"} cores{memory ? `, ${memory} GB` : ""}
    </p>
  {/if}
  {#if phase === "done"}
    <p class="t-body">Done. Please send a screenshot of this screen.</p>
  {/if}
</main>

<style>
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: var(--s2) 0; border-bottom: 1px solid var(--line); }
  th { color: var(--dim); font-weight: 400; }
</style>
