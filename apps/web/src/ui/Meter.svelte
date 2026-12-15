<script lang="ts">
  /**
   * A meter: a track, the target zone (left 34 percent, width 32 percent) and a dot. `at` is 0 to 100.
   * The dot moves with a transform over .6 s; it lands where `left: at%` would put it.
   */
  let { at, glow = false }: { at: number; glow?: boolean } = $props();
  const place = $derived(Math.min(100, Math.max(0, at)));
</script>

<span class="track" role="img" aria-label="Reading {Math.round(place)} percent along the track">
  <span class="zone"></span>
  <!-- The rail is as wide as the track, so a percentage translate is a percentage of the track. -->
  <span class="rail k-ease" style="transform: translateX({place}%)"><span class="dot" class:glow></span></span>
</span>

<style>
  .track {
    position: relative;
    display: block;
    height: 8px;
    border-radius: 4px;
    background: var(--track);
  }
  .zone {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 34%;
    width: 32%;
    border-radius: 4px;
    background: var(--zone);
  }
  .rail {
    position: absolute;
    top: -3px;
    left: 0;
    width: 100%;
    height: 14px;
    pointer-events: none;
    transition: transform 0.6s var(--ease-out);
  }
  .dot {
    position: absolute;
    top: 0;
    left: 0;
    width: 14px;
    height: 14px;
    margin-left: -7px;
    border-radius: 50%;
    background: var(--acc);
    box-shadow: 0 0 0 3px var(--base);
  }
  .dot.glow {
    box-shadow:
      0 0 0 3px var(--base),
      0 0 12px var(--acc);
  }
</style>
