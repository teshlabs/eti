<script lang="ts">
  import { FAMILY_WORDS, instrumentNode, type FamilyId, type InstrumentFrame } from "@eti/ml";

  /**
   * What Etí hears playing, read from the instrument contract and never from a fixed list. Each entry
   * is a row with how sure Etí is, as a bar and a number, so a volunteer can see a guess is a guess.
   * Entries are shown at the depth their confidence supports ("Drums", then "Drum kit", then "Hi-hat").
   * Families heard too faintly to name are one quiet "not sure" line, never promoted to a guess.
   * When nothing is playing it is one calm line, not empty boxes. When the room check heard no music
   * and no speech, that line says so in a word: room noise, never an instrument.
   */
  let { frame, limit = 6 }: { frame: InstrumentFrame | null; limit?: number } = $props();

  const label = (id: string): string => instrumentNode(id)?.label ?? id;
  const unsure = (f: FamilyId): string => FAMILY_WORDS[f];
  // The room check ran and found nothing musical: the frame is empty by design, and the line says why.
  const roomOnly = $derived(frame !== null && !frame.unknown && (frame.heard === "room-noise" || frame.heard === "silence"));
  const empty = $derived(frame !== null && !frame.unknown && frame.playing.length === 0 && frame.unsure.length === 0);
  const rows = $derived(frame && !frame.unknown ? [...frame.playing].sort((a, b) => b.confidence - a.confidence).slice(0, limit) : []);
  const pct = (c: number): number => Math.round(Math.min(1, Math.max(0, c)) * 100);
</script>

<section class="hearing" aria-label="What Etí hears playing" aria-live="polite">
  <div class="head">
    <span class="t-label dim">What Etí hears</span>
    {#if rows.length > 0}<span class="t-label dim">How sure</span>{/if}
  </div>
  {#if frame === null || frame.unknown}
    <p class="t-small dim calm">Still learning the room</p>
  {:else if roomOnly}
    <p class="room calm"><span class="t-body">Room noise</span><span class="t-small dim">{frame?.heard === "silence" ? "Very quiet. No music or speech." : "No music or speech, so nothing is named."}</span></p>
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
    {#if frame.unsure.length > 0}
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
</style>
