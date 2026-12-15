<script lang="ts">
  /** The top of a screen: the mark, a title and a line under it, and on the right a glass pill with the current service moment. */
  let { title, sub, moment, onmoment }: { title: string; sub: string; moment?: string; onmoment?: () => void } = $props();
</script>

<header>
  <div class="who">
    <svg width="30" height="30" viewBox="0 0 512 512" role="img" aria-label="Etí">
      <rect width="512" height="512" rx="120" style="fill: var(--brand-tile)" />
      <g fill="none" style="stroke: var(--brand-mark)" stroke-width="28" stroke-linecap="round"><path d="M176 360V188a80 80 0 0 1 160 0v28" /><path d="M336 216c0 56-40 64-40 112a56 56 0 0 1-56 56" /><path d="M256 188v68" /></g>
    </svg>
    <div class="col"><span class="k-title">{title}</span><span class="sub">{sub}</span></div>
  </div>
  {#if moment}
    <button class="g cap pill" onclick={onmoment}><span class="dot"></span>{moment}</button>
  {/if}
</header>

<style>
  header {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: calc(16px + env(safe-area-inset-top, 0px)) 18px 8px;
  }
  .who {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .col {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .k-title {
    font-size: 15px;
    font-weight: 600;
  }
  .sub {
    font-size: 12px;
    color: var(--dim);
  }
  .pill {
    height: 38px;
    padding: 0 14px;
    color: var(--text);
    font: 600 13px Inter, "SF Pro Display", system-ui, sans-serif;
    letter-spacing: inherit;
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--acc);
  }
</style>
