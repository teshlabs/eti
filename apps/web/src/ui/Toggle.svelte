<script lang="ts">
  import { tick } from "../lib/haptics";
  /**
   * A switch with its words beside it. On is filled in the text colour with a tick-shaped thumb mark, off is empty,
   * so the state never depends on colour alone.
   */
  let { label, detail, checked, onchange, disabled = false }: { label: string; detail?: string | undefined; checked: boolean; onchange: (next: boolean) => void; disabled?: boolean } = $props();
</script>

<button type="button" class="tg" role="switch" aria-checked={checked} {disabled} onclick={() => { tick(); onchange(!checked); }}>
  <span class="text">
    <span>{label}</span>
    {#if detail}<span class="t-small dim">{detail}</span>{/if}
  </span>
  <span class="track" class:on={checked}><span class="thumb k-ease"></span></span>
  <span class="word t-small">{checked ? "On" : "Off"}</span>
</button>

<style>
  .tg {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: 56px;
    padding: var(--s2) var(--s4);
    border: 0;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .tg:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .text {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .track {
    position: relative;
    width: 52px;
    height: 32px;
    border-radius: 16px;
    border: 2px solid var(--faint);
    flex: none;
  }
  .track.on {
    background: var(--accent);
    border-color: var(--accent);
  }
  .thumb {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--faint);
    transition: transform 0.2s var(--ease-out), background 0.2s var(--ease-out);
  }
  .on .thumb {
    transform: translateX(20px);
    background: var(--onAccent);
  }
  .word {
    width: 24px;
    color: var(--dim);
  }
</style>
