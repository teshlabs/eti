<script lang="ts">
  import { momentWord, type VenueType } from "./lib/venue";
  import { formatClock, formatDuration, type ServiceReport } from "@eti/engine";
  import { savePdf, shareReport } from "./lib/report-share";
  import { saveFile } from "./lib/share-file";
  import { Button, ListGroup, TopBar } from "./ui";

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

  // The result reads as a chip: green when the fix helped, amber when it made things worse, plain otherwise.
  const resultTone = (r: string): string => (r === "Helped" ? "good" : r === "Worse" ? "worse" : "plain");

  async function send(): Promise<void> {
    const result = await shareReport(report, churchName, { navigator, download: saveFile });
    sendNote = result === "copied" ? "Copied. Paste it into a message." : result === "downloaded" ? "Saved as a PDF on this phone." : "";
  }
  function pdf(): void {
    savePdf(report, churchName, saveFile);
    sendNote = "Saved as a PDF on this phone.";
  }
</script>

<section class="page report">
  <TopBar title="{date} · {formatDuration(report.durationSeconds)}">
    {#snippet right()}<Button variant="quiet" size="sm" full={false} onclick={onDone}>Done</Button>{/snippet}
  </TopBar>

  <header class="verdict">
    <p class="t-label">Service report</p>
    <h1 class="headline">{report.headline}</h1>
    <p class="summary">{report.summary}</p>
  </header>

  <section class="stats" aria-label="The service in four numbers">
    {#each report.stats as s (s.label)}
      <div class="stat">
        <span class="value mono">{s.value}</span>
        <span class="statlabel">{s.label}</span>
      </div>
    {/each}
  </section>

  <section class="stack">
    <div class="head2">
      <h2 class="t-label">How loud, all service</h2>
      {#if chart && chart.bands.length > 0}<span class="t-small dim key"><span class="swatch" aria-hidden="true"></span>Good range</span>{/if}
    </div>
    {#if chart}
      <div class="chart">
      <svg width="100%" viewBox="0 0 350 110" role="img" aria-label={report.loudestSentence}>
        {#each chart.bands as b, i (i)}<rect x={b.x} y={b.y} width={b.w} height={b.h} fill="var(--goodSoft)" />{/each}
        <path d={chart.path} fill="none" stroke="var(--text)" stroke-width="2" />
        {#if chart.loudest}<circle cx={chart.loudest.x} cy={chart.loudest.y} r="5" fill="none" stroke="var(--text)" stroke-width="2" />{/if}
        <line x1="0" y1="96" x2="350" y2="96" stroke="var(--line)" />
        {#each chart.strip as s, i (i)}<rect x={s.x} y="100" width={s.w} height="8" fill={s.dark ? "var(--dim)" : "var(--track)"} rx="2" />{/each}
      </svg>
      <div class="legend t-small dim">
        {#each report.segments as s, i (i)}<span style:flex={Math.max(1, Math.round(s.to - s.from))}>{segLabel(s)}</span>{/each}
      </div>
      </div>
    {/if}
    <p class="t-body">{report.loudestSentence}</p>
  </section>

  <section class="stack">
    <h2 class="t-label">What was fixed</h2>
    {#if report.fixes.length === 0}
      <p class="t-body dim">Nothing needed fixing.</p>
    {:else}
      <ListGroup label="What was fixed">
        {#each report.fixes as f, i (i)}
          <div class="lr fix" role="listitem">
            <span class="when mono">{formatClock(f.t)}</span>
            <span class="what">{f.what}</span>
            <span class="result {resultTone(f.result)}">{f.result}</span>
          </div>
        {/each}
      </ListGroup>
    {/if}
  </section>

  <section class="panel next">
    <h2 class="t-label">For next Sunday</h2>
    {#if report.nextSunday.length === 0}
      <p class="t-body dim">Nothing to plan for.</p>
    {:else}
      <ol class="t-body">
        {#each report.nextSunday as note, i (i)}<li>{note}</li>{/each}
      </ol>
    {/if}
    <span class="t-small dim">Saved. The app starts next Sunday with these in mind.</span>
  </section>

  <section class="ears">
    <h2 class="t-label">Ears in the room</h2>
    <p class="t-body">{report.ears.sentence}</p>
  </section>

  <div class="stack">
    <Button variant="primary" size="lg" onclick={send}>Send to head of media</Button>
    <Button onclick={pdf}>Save as PDF</Button>
    {#if sendNote}<p class="t-small dim" role="status">{sendNote}</p>{/if}
  </div>
</section>

<style>
  /* Report, Cue card: the verdict first in big words, four numbers a sound person checks, then the story. */
  .verdict {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    padding-top: var(--s2);
  }
  .verdict p,
  .verdict h1 {
    margin: 0;
  }
  .headline {
    font-size: 32px;
    line-height: 35px;
    font-weight: 750;
    letter-spacing: -0.03em;
    text-wrap: balance;
  }
  .summary {
    font-size: 18px;
    line-height: 25px;
    color: var(--dim);
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--s2);
  }
  .stat {
    background: var(--surface);
    border-radius: 18px;
    padding: 14px var(--s4) var(--s4);
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .value {
    font-family: var(--mono);
    font-size: 30px;
    line-height: 36px;
    font-weight: 500;
    letter-spacing: -0.03em;
    white-space: nowrap;
  }
  .statlabel {
    font-size: 14px;
    line-height: 19px;
    font-weight: 600;
    color: var(--dim);
  }
  /* The chart sits on its own panel so the good-range band and the service strip read against it. */
  .chart {
    background: var(--surface);
    border-radius: 18px;
    padding: var(--s4) var(--s4) var(--s3);
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
  .key {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .swatch {
    width: 14px;
    height: 10px;
    border-radius: 3px;
    background: var(--goodSoft);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--good) 45%, transparent);
  }
  .head2 {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--s3);
  }
  .legend {
    display: flex;
    gap: 2px;
  }
  .legend span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .fix {
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--s3);
    min-height: 56px;
    padding: var(--s3) var(--s4);
  }
  .when {
    font-family: var(--mono);
    font-size: 13px;
    color: var(--dim);
  }
  .result {
    font-size: 13px;
    line-height: 18px;
    font-weight: 600;
    padding: 3px 10px;
    border-radius: var(--r-pill);
    background: var(--raised);
    color: var(--dim);
    white-space: nowrap;
  }
  .result.good {
    background: var(--goodSoft);
    color: var(--good);
  }
  .result.worse {
    background: var(--warnSoft);
    color: var(--warn);
  }
  .ears {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    padding-top: var(--s3);
    border-top: 1px solid var(--line);
  }
  .ears h2,
  .ears p {
    margin: 0;
  }
  ol {
    margin: 0;
    padding-left: var(--s5);
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
</style>
