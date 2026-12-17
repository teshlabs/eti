<script lang="ts" generics="T extends string">
  import { tick } from "../lib/haptics";
  /** One choice out of a few, as a row of equal segments. The chosen one is filled and marked, so it is not colour alone. */
  let { label, options, value, onchange }: { label: string; options: { value: T; label: string }[]; value: T; onchange: (next: T) => void } = $props();
</script>

<div class="seg" role="radiogroup" aria-label={label}>
  {#each options as o (o.value)}
    <button type="button" role="radio" aria-checked={value === o.value} class:on={value === o.value} onclick={() => { tick(); onchange(o.value); }}>{o.label}</button>
  {/each}
</div>

<style>
  .seg {
    display: flex;
    border-radius: var(--r-pill);
    padding: 4px;
    gap: 4px;
    background: var(--raised);
    box-shadow: inset 0 0 0 1px var(--line);
  }
  button {
    flex: 1;
    min-height: 44px;
    border: 0;
    border-radius: var(--r-pill);
    background: transparent;
    color: var(--text);
    padding: 0 var(--s2);
    font-size: 14px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
  }
  button.on {
    background: var(--accent);
    color: var(--onAccent);
    font-weight: 600;
  }
</style>
