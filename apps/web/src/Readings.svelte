<script lang="ts">
  import type { ReadingGroup } from "./lib/readings";

  /** The Show numbers panel: each group is a heading, rows of label and value, and a short line of detail under a row. */
  let { groups, label = "Numbers" }: { groups: ReadingGroup[]; label?: string } = $props();
</script>

<section class="readings" aria-label={label}>
  {#each groups as group (group.id)}
    <div class="group">
      <h3 class="t-label dim">{group.title}</h3>
      <dl>
        {#each group.rows as row (row.label)}
          <div class="row" class:off={row.tone === "off"} class:danger={row.tone === "danger"}>
            <dt>{row.label}</dt>
            <dd class="num">{row.value}</dd>
            {#if row.detail}<p class="detail t-small dim">{row.detail}</p>{/if}
          </div>
        {/each}
      </dl>
      {#if group.note}<p class="note t-small dim">{group.note}</p>{/if}
    </div>
  {/each}
</section>

<style>
  .readings {
    display: flex;
    flex-direction: column;
    gap: var(--s4);
  }
  /* Each group is its own instrument panel, the way a desk groups its meters, so the eye finds "Feedback"
     or "Level" before reading a single row. */
  .group {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    background: var(--surface);
    color: var(--text);
    border-radius: 18px;
    padding: 14px var(--s4) var(--s3);
    /* The red feedback page re-tints dim and line for itself; on this panel they return to the theme's own. */
    --dim: var(--faint);
    --line: color-mix(in srgb, var(--text) 14%, transparent);
  }
  h3 {
    margin: 0;
  }
  dl {
    margin: 0;
    display: flex;
    flex-direction: column;
  }
  /* One reading per row: the label on the left, the value right-aligned in the mono face so columns line up. */
  .row {
    display: grid;
    grid-template-columns: 1fr auto;
    column-gap: var(--s3);
    align-items: baseline;
    /* Without this the grid shares the 40 px between the reading and its note, which pushes the note
       away from the reading it explains. */
    align-content: center;
    min-height: 40px;
    padding: 10px 0 8px;
    border-top: 1px solid var(--line);
  }
  dt {
    color: var(--text);
  }
  dd {
    margin: 0;
    text-align: right;
    font-family: var(--mono);
    font-size: 16px;
    font-weight: 500;
    letter-spacing: -0.01em;
    font-variant-numeric: tabular-nums;
    color: var(--text);
  }
  .row.off dd {
    color: var(--warn);
  }
  .row.danger dd {
    color: var(--danger);
    font-weight: 600;
  }
  .detail {
    grid-column: 1 / -1;
    margin: var(--s1) 0 0;
  }
  .note {
    margin: 0;
  }
</style>
