<script lang="ts">
  import { FAMILY_WORDS, instrumentNode, type FamilyId, type InstrumentFrame } from "@eti/ml";

  /**
   * What Etí hears playing, read from the instrument contract and never from a fixed list. Each entry
   * is shown at the depth its confidence supports, so the same chip can read "Drums", then "Drum kit",
   * then "Hi-hat". Families heard too faintly to name are shown as "Not sure", never promoted to a guess.
   * The strip keeps its height whatever it holds, so nothing below it moves when the room changes.
   */
  let { frame }: { frame: InstrumentFrame | null } = $props();

  const label = (id: string): string => instrumentNode(id)?.label ?? id;
  const unsure = (f: FamilyId): string => `${FAMILY_WORDS[f]}: not sure`;
  const empty = $derived(frame !== null && !frame.unknown && frame.playing.length === 0 && frame.unsure.length === 0);
</script>

<section class="hearing" aria-label="What Etí hears playing" aria-live="polite">
  <span class="t-label dim lead">Hearing</span>
  <ul>
    {#if frame === null || frame.unknown}
      <li class="t-small dim">Still learning the room</li>
    {:else if empty}
      <li class="t-small dim">Nothing playing yet</li>
    {:else}
      {#each frame.playing as d (d.id)}
        <li class="chip" data-depth={d.depth}>{label(d.id)}</li>
      {/each}
      {#each frame.unsure as f (f)}
        <li class="chip unsure">{unsure(f)}</li>
      {/each}
    {/if}
  </ul>
</section>

<style>
  .hearing {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    min-height: 72px;
  }
  .lead {
    font-weight: 600;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
  .chip {
    padding: 6px var(--s3);
    min-height: 32px;
    display: inline-flex;
    align-items: center;
    border-radius: var(--r-sm);
    font-size: 14px;
    font-weight: 600;
    border: 1px solid var(--faint);
    background: var(--raised);
  }
  /* The deeper the depth, the more specific the claim; the chip says so with a heavier edge, not just its words. */
  .chip[data-depth="part"] {
    border-color: var(--accent);
  }
  /* Not sure is dashed and quieter: it must never look like a claim. */
  .unsure {
    font-weight: 400;
    border-style: dashed;
    background: transparent;
    color: var(--dim);
  }
</style>
