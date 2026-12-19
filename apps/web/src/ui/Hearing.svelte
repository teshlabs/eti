<script lang="ts">
  import { FAMILY_WORDS, instrumentNode, type FamilyId, type InstrumentFrame } from "@eti/ml";
  import Icon from "./Icon.svelte";

  /**
   * What Etí hears playing, read from the instrument contract and never from a fixed list. Each entry
   * is a row with how sure Etí is, as a bar and a number, so a volunteer can see a guess is a guess.
   * Entries are shown at the depth their confidence supports ("Drums", then "Drum kit", then "Hi-hat").
   * Families heard too faintly to name are one quiet "not sure" line, never promoted to a guess.
   * When nothing is playing it is one calm line, not empty boxes. When the room check heard no music
   * and no speech, that line says so in a word: room noise, never an instrument.
   * `compact` is the Live panel: half a screen wide, the surest few, each a name and a number over a
   * thin bar, so it sits beside the feedback watch without scrolling.
   */
  let { frame, limit = 6, compact = false }: { frame: InstrumentFrame | null; limit?: number; compact?: boolean } = $props();

  const label = (id: string): string => instrumentNode(id)?.label ?? id;
  const unsure = (f: FamilyId): string => FAMILY_WORDS[f];
  // The room check ran and found nothing musical: the frame is empty by design, and the line says why.
  const roomOnly = $derived(frame !== null && !frame.unknown && (frame.heard === "room-noise" || frame.heard === "silence"));
  const empty = $derived(frame !== null && !frame.unknown && frame.playing.length === 0 && frame.unsure.length === 0);
  // The frame's own order is kept: readers list the surest first, and the steady list keeps a part in
  // its place until another is clearly ahead, so re-sorting here would bring the jumping back.
  const rows = $derived(frame && !frame.unknown ? frame.playing.slice(0, limit) : []);
  const pct = (c: number): number => Math.round(Math.min(1, Math.max(0, c)) * 100);
</script>

<section class="hearing" class:compact aria-label="What Etí hears playing" aria-live="polite">
  <div class="head">
    <span class="t-label dim">{#if compact}<Icon name="ear" size={16} />Hearing{:else}What Etí hears{/if}</span>
    {#if rows.length > 0 && !compact}<span class="t-label dim">How sure</span>{/if}
    <!-- In the panel the count of the rest sits in the title row, so it costs no line of its own. -->
    {#if compact && frame && !frame.unknown && frame.playing.length > limit}<span class="t-label dim more" aria-label="{frame.playing.length - limit} more">+{frame.playing.length - limit}</span>{/if}
  </div>
  {#if frame === null || frame.unknown}
    <p class="t-small dim calm">Still learning the room</p>
  {:else if roomOnly}
    <p class="room calm"><span class="t-body">Room noise</span><span class="t-small dim">{frame?.heard === "silence" ? "Very quiet. No music or speech." : compact ? "No music or speech." : "No music or speech, so nothing is named."}</span></p>
  {:else if empty}
    <p class="t-small dim calm">Nothing playing yet</p>
  {:else}
    <ul>
      {#each rows as d (d.id)}
        <li class="row" data-depth={d.depth}>
          <span class="name">{label(d.id)}</span>
          <span class="bar" aria-hidden="true"><span class="fill" style="transform: scaleX({pct(d.confidence) / 100})"></span></span>
          <span class="num pct">{pct(d.confidence)}%</span>
        </li>
      {/each}
    </ul>
    {#if frame.unsure.length > 0 && !(compact && frame.playing.length > limit)}
      <p class="t-small dim unsure">Not sure yet: {frame.unsure.map(unsure).join(", ")}</p>
    {/if}
  {/if}
</section>

<style>
  .hearing {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }
  .head {
    display: flex;
    justify-content: space-between;
  }
  .calm {
    margin: 0;
    min-height: 44px;
    display: flex;
    align-items: center;
    border-top: 1px solid var(--line);
  }
  .room {
    justify-content: space-between;
    gap: var(--s3);
  }
  .room .t-body {
    color: var(--text);
  }
  .room .t-small {
    text-align: right;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 88px 44px;
    align-items: center;
    gap: var(--s3);
    min-height: 44px;
    border-top: 1px solid var(--line);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bar {
    height: 4px;
    border-radius: 2px;
    background: var(--track);
    overflow: hidden;
  }
  .fill {
    display: block;
    height: 100%;
    background: var(--text);
    transform-origin: left;
    transition: transform 0.28s var(--ease-out);
  }
  .pct {
    text-align: right;
    font-size: 14px;
    color: var(--dim);
  }
  .unsure {
    margin: 0;
    border-top: 1px solid var(--line);
    padding-top: var(--s2);
  }
  .head .t-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  /* The Live panel: a framed half-width box; each row a name and a number, with the bar beneath. */
  .compact {
    gap: 6px;
    min-width: 0;
    padding: 14px 16px 12px;
    border: 1px solid var(--line);
    border-radius: var(--r-md);
    background: var(--surface);
  }
  .compact .head {
    min-height: 20px;
  }
  .compact .more {
    margin-left: auto;
    white-space: nowrap;
    letter-spacing: 0;
  }
  .compact .row {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-rows: auto 3px;
    gap: 2px var(--s2);
    min-height: 0;
    padding: 3px 0 4px;
    border-top: 0;
  }
  .compact .name {
    font-size: 15px;
    line-height: 20px;
  }
  .compact .pct {
    grid-row: 1;
    grid-column: 2;
    font-size: 13px;
    line-height: 20px;
  }
  .compact .bar {
    grid-row: 2;
    grid-column: 1 / -1;
    height: 3px;
  }
  .compact .calm {
    min-height: 0;
    border-top: 0;
  }
  .compact .room {
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
  }
  .compact .room .t-small {
    text-align: left;
  }
  .compact .unsure {
    border-top: 0;
    padding-top: 0;
    font-size: 13px;
    line-height: 18px;
  }
</style>
