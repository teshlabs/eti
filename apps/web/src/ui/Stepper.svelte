<script lang="ts">
  import Icon from "./Icon.svelte";
  import { tick } from "../lib/haptics";
  /** A number you change one at a time. Both buttons are 44 px and say what they change; the ends disable themselves. */
  let { label, value, min = 0, max = 99, onchange }: { label: string; value: number; min?: number; max?: number; onchange: (next: number) => void } = $props();
</script>

<div class="st" role="group" aria-label={label}>
  <button type="button" aria-label="One fewer {label}" disabled={value <= min} onclick={() => { tick(); onchange(value - 1); }}><Icon name="minus" size={20} /></button>
  <span class="v num" aria-live="polite">{value}</span>
  <button type="button" aria-label="One more {label}" disabled={value >= max} onclick={() => { tick(); onchange(value + 1); }}><Icon name="plus" size={20} /></button>
</div>

<style>
  .st {
    display: inline-flex;
    align-items: center;
    border-radius: var(--r-pill);
    background: var(--raised);
    box-shadow: inset 0 0 0 1px var(--line);
  }
  button {
    width: 44px;
    height: 44px;
    border: 0;
    background: transparent;
    color: var(--text);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    border-radius: var(--r-pill);
  }
  button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .v {
    min-width: 36px;
    text-align: center;
    font-weight: 600;
  }
</style>
