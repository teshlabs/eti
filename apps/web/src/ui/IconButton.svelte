<script lang="ts">
  import Icon, { type IconName } from "./Icon.svelte";
  import { tick } from "../lib/haptics";
  /** A 44 px square button holding one glyph. It always has a spoken label, since the glyph has no words. */
  let { icon, label, onclick, disabled = false }: { icon: IconName; label: string; onclick?: (e: MouseEvent) => void; disabled?: boolean } = $props();
</script>

<button type="button" class="ib" aria-label={label} {disabled} onclick={(e) => { tick(); onclick?.(e); }}>
  <Icon name={icon} />
</button>

<style>
  .ib {
    width: 44px;
    height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: var(--r-pill);
    background: transparent;
    color: var(--text);
    cursor: pointer;
  }
  .ib:disabled {
    opacity: 0.45;
    cursor: default;
  }
</style>
