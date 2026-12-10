<script lang="ts">
  import { momentWord, type VenueType } from "./lib/venue";
  import { formatClock, formatDuration, type ServiceReport } from "@eti/engine";
  import { browserDownload, savePdf, shareReport } from "./lib/report-share";

  let { report, churchName, venue = "church", onDone }: { report: ServiceReport; churchName: string; venue?: VenueType; onDone: () => void } = $props();
  const segLabel = (s: ServiceReport["segments"][number]): string => (s.moment ? momentWord(s.moment, venue) : s.label);

  let sendNote = $state("");

  const date = $derived(new Date(report.startedAt).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }));

  // Chart: 350 by 110. The scale follows the data and the good ranges, in whole steps of 5 dB.
  const chart = $derived.by(() => {
    const dbs = report.series.map((p) => p[1]);
    if (dbs.length < 2) return null;
    const ranges = report.segments.flatMap((s) => (s.range ? [s.range] : []));
    const lo = Math.floor(Math.min(...dbs, ...ranges.map((r) => r.low), 60) / 5) * 5;
    const hi = Math.ceil(Math.max(...dbs, ...ranges.map((r) => r.high), 90) / 5) * 5;
    const total = Math.max(1, report.durationSeconds);
    const x = (t: number): number => (Math.min(t, total) / total) * 350;
    const y = (db: number): number => 90 - ((db - lo) / (hi - lo)) * 80;
    const path = report.series.map(([t, db], i) => `${i === 0 ? "M" : "L"}${x(t).toFixed(1)} ${y(db).toFixed(1)}`).join(" ");
    const bands = report.segments.flatMap((s) => (s.range ? [{ x: x(s.from), w: Math.max(0.5, x(s.to) - x(s.from)), y: y(s.range.high), h: y(s.range.low) - y(s.range.high) }] : []));
    const loudest = report.loudest ? { x: x(report.loudest.t), y: y(report.loudest.db) } : null;
    const strip = report.segments.map((s, i) => ({ x: x(s.from), w: Math.max(0.5, x(s.to) - x(s.from)), label: segLabel(s), dark: i % 2 === 0 }));
    return { path, bands, loudest, strip, lo, hi };
  });

  const resultColour = (r: string): string => (r === "Helped" ? "#6fd08c" : r === "Worse" ? "#ff5a1f" : "var(--dim)");

  async function send(): Promise<void> {
    const result = await shareReport(report, churchName, { navigator, download: browserDownload });
    sendNote = result === "copied" ? "Copied. Paste it into a message." : result === "downloaded" ? "Saved as a PDF on this phone." : "";
  }
  function pdf(): void {
    savePdf(report, churchName, browserDownload);
    sendNote = "Saved as a PDF on this phone.";
  }
</script>

<section class="report">
  <div class="top">
    <button class="done" onclick={onDone}>Done</button>
    <span class="dim">{date} · {formatDuration(report.durationSeconds)}</span>
  </div>

  <header>
    <span class="kicker">Service report</span>
    <h1>{report.headline}</h1>
    <p class="dim">{report.summary}</p>
  </header>

  <section class="stats">
    {#each report.stats as s (s.label)}
      <div class="stat">
        <span class="value">{s.value}</span>
        <span class="label">{s.label}</span>
      </div>
    {/each}
  </section>

  <section class="block">
    <div class="head">
      <h2>How loud, all service</h2>
      {#if chart}<span class="small dim">Band = good range</span>{/if}
    </div>
    {#if chart}
      <svg width="100%" viewBox="0 0 350 110" role="img" aria-label={report.loudestSentence}>
        {#each chart.bands as b, i (i)}<rect x={b.x} y={b.y} width={b.w} height={b.h} fill="#22221f" />{/each}
        <path d={chart.path} fill="none" stroke="#ecebe6" stroke-width="2" />
        {#if chart.loudest}<circle cx={chart.loudest.x} cy={chart.loudest.y} r="5" fill="none" stroke="#ff5a1f" stroke-width="2" />{/if}
        <line x1="0" y1="96" x2="350" y2="96" stroke="#3d3d37" />
        {#each chart.strip as s, i (i)}<rect x={s.x} y="100" width={s.w} height="8" fill={s.dark ? "#4a4a44" : "#2c2c28"} />{/each}
      </svg>
      <div class="legend">
        {#each report.segments as s, i (i)}<span style:flex={Math.max(1, Math.round(s.to - s.from))}>{segLabel(s)}</span>{/each}
      </div>
    {/if}
    <p>{report.loudestSentence}</p>
  </section>

  <section class="block">
    <h2>What was fixed</h2>
    {#if report.fixes.length === 0}
      <p class="dim">Nothing needed fixing.</p>
    {/if}
    {#each report.fixes as f, i (i)}
      <div class="fix">
        <span class="when">{formatClock(f.t)}</span>
        <span>{f.what}</span>
        <span class="result" style:color={resultColour(f.result)}>{f.result}</span>
      </div>
    {/each}
  </section>

  <section class="next">
    <h2>For next Sunday</h2>
    {#if report.nextSunday.length === 0}
      <p class="dim">Nothing to plan for.</p>
    {:else}
      <ol>
        {#each report.nextSunday as note, i (i)}<li>{note}</li>{/each}
      </ol>
    {/if}
    <span class="small dim">Saved. The app starts next Sunday with these in mind.</span>
  </section>

  <section class="ears">
    <h2>Ears in the room</h2>
    <p>{report.ears.sentence}</p>
  </section>

  <div class="actions">
    <button class="send" onclick={send}>Send to head of media</button>
    <button class="pdf" onclick={pdf}>Save as PDF</button>
    {#if sendNote}<p class="small dim" role="status">{sendNote}</p>{/if}
  </div>
</section>

<style>
  .report {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    font-size: 15px;
  }
  .done {
    min-height: 44px;
    min-width: 44px;
    background: transparent;
    border: 0;
    padding: 0;
    color: var(--text);
    font: inherit;
    cursor: pointer;
  }
  header {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .kicker {
    font-size: 13px;
    font-weight: 600;
    color: var(--dim);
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
    font-size: 18px;
    font-weight: 600;
  }
  p {
    margin: 0;
    font-size: 15px;
    line-height: 20px;
  }
  .dim {
    color: var(--dim);
  }
  .small {
    font-size: 13px;
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .stat {
    background: var(--panel);
    border-radius: 14px;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .value {
    font-size: 28px;
    line-height: 38px;
    font-weight: 600;
  }
  .label {
    font-size: 14px;
    line-height: 18px;
    color: var(--dim);
  }
  .block {
    display: flex;
    flex-direction: column;
    gap: 10px;
    border-top: 1px solid #2c2c28;
    padding-top: 14px;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }
  .legend {
    display: flex;
    font-size: 12px;
    color: var(--dim);
    gap: 2px;
  }
  .legend span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: clip;
  }
  .fix {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr) auto;
    gap: 8px;
    align-items: baseline;
    padding: 10px 0;
    border-bottom: 1px solid #2c2c28;
    font-size: 15px;
    line-height: 20px;
  }
  .when {
    font-size: 14px;
    color: var(--dim);
  }
  .result {
    font-size: 14px;
    font-weight: 600;
  }
  .next {
    background: var(--panel);
    border-radius: 14px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  ol {
    margin: 0;
    padding: 0 0 0 20px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 15px;
    line-height: 21px;
  }
  .ears {
    display: flex;
    flex-direction: column;
    gap: 6px;
    border-top: 1px solid #2c2c28;
    padding-top: 14px;
  }
  .actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .send {
    min-height: 52px;
    border-radius: 12px;
    border: 0;
    background: var(--accent);
    color: #0e0e0c;
    font: inherit;
    font-size: 17px;
    font-weight: 600;
    cursor: pointer;
  }
  .pdf {
    min-height: 48px;
    border-radius: 12px;
    border: 1.5px solid #4a4a44;
    background: none;
    color: var(--text);
    font: inherit;
    font-size: 15px;
    cursor: pointer;
  }
  @media print {
    .actions,
    .done {
      display: none;
    }
  }
</style>
