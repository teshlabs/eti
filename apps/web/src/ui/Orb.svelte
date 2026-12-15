<script lang="ts">
  /**
   * The orb: two rings that expand and fade, a breathing core and, on the main screen, a check mark.
   * 196 px on Live, 64 px fast on feedback, 58 px still on the result card.
   */
  let { size = 196, fast = false, check = false }: { size?: number; fast?: boolean; check?: boolean } = $props();
</script>

<div class="orb" class:k-fast={fast} style="width: {size}px; height: {size}px" aria-hidden="true">
  <span class="k-rg ring"></span>
  <span class="k-rg2 ring"></span>
  <span class="k-br core"></span>
  {#if check}
    <svg width="56" height="56" viewBox="0 0 24 24" style="position: relative"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="var(--accText)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
  {/if}
</div>

<style>
  .orb {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .ring {
    position: absolute;
    inset: 6px;
    border-radius: 50%;
    border: 1.5px solid var(--acc);
  }
  .core {
    position: absolute;
    inset: 22px;
    border-radius: 50%;
    background:
      radial-gradient(circle at 34% 30%, var(--orb-hi), var(--orb-hi-clear) 22%),
      radial-gradient(circle at 50% 60%, var(--acc), var(--accDeep) 72%);
    box-shadow:
      0 0 34px var(--glow),
      inset 0 -10px 24px var(--orb-shade);
  }
</style>
