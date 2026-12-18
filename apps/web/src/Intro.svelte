<script lang="ts">
  import { onMount } from "svelte";
  import { logo } from "./lib/logo.svelte";
  import { openingSoundOn, playOpening } from "./lib/opening-sound";

  /**
   * The opening, on every cold start: the ear mark draws itself, a row of meter bars springs up
   * and the one amber bar lights on the second stroke of the opening sound, then the name, then
   * everything lifts away onto the welcome or Home underneath. A tap skips it. People who ask
   * their phone for less motion get neither the picture nor the sound.
   */
  let { onDone }: { onDone: () => void } = $props();

  // The same shape as the welcome row, so the opening hands over to a picture you already saw.
  const BARS = [0.3, 0.5, 0.8, 0.55, 1, 0.7, 0.4, 0.65, 0.9, 0.5, 0.35, 0.6, 0.45, 0.25];
  const HOT = 4;
  // Long enough to read the name; anything longer starts to feel like waiting.
  const HOLD_MS = 1500;
  const LEAVE_MS = 380;

  const START_CAP_MS = 450;

  let go = $state(false);
  let leaving = $state(false);
  let finished = false;

  function finish(): void {
    if (finished) return;
    finished = true;
    onDone();
  }

  function leave(): void {
    if (leaving) return;
    leaving = true;
    setTimeout(finish, LEAVE_MS);
  }

  onMount(() => {
    // Sound and picture start together; if the phone will not play yet, the picture runs alone.
    let soundOn = true;
    try {
      soundOn = openingSoundOn(localStorage);
    } catch {
      // No storage: keep the default.
    }
    // The picture waits for the sound to start (a few tenths of a second at most on a slow phone), so
    // the amber bar lands on the chord; past the cap it starts anyway and the sound joins late or not at all.
    let hold: ReturnType<typeof setTimeout> | undefined;
    const begin = (): void => {
      if (go) return;
      go = true;
      hold = setTimeout(leave, HOLD_MS);
    };
    const cap = setTimeout(begin, START_CAP_MS);
    if (soundOn) void playOpening().catch(() => false).then(begin);
    else begin();
    // A safety net: the welcome must never stay hidden behind the opening.
    const hard = setTimeout(finish, START_CAP_MS + HOLD_MS + LEAVE_MS + 600);
    return () => {
      clearTimeout(cap);
      clearTimeout(hold);
      clearTimeout(hard);
    };
  });
</script>

<!-- A tap anywhere skips; the keyboard gets the same through the button. -->
<div class="intro" class:go class:leaving aria-hidden="true">
  <button class="skip" tabindex="-1" onclick={leave} aria-label="Skip the opening"></button>
  <div class="stage">
    <div class="mark" class:cream={logo.style === "cream"}>
      <svg width="112" height="112" viewBox="96 96 320 320" fill="none" stroke-width="28" stroke-linecap="round">
        <path class="s1" pathLength="1" d="M176 360V188a80 80 0 0 1 160 0v28" />
        <path class="s2" pathLength="1" d="M336 216c0 56-40 64-40 112a56 56 0 0 1-56 56" />
        <path class="s3" pathLength="1" d="M256 188v68" />
      </svg>
    </div>
    <div class="bars">
      {#each BARS as h, i (i)}
        <span class:hot={i === HOT} style="height: {h * 40}px; --i: {i}"></span>
      {/each}
    </div>
    <div class="name">
      <span class="wordmark">Etí</span>
      <span class="by">by Tesh Labs</span>
    </div>
  </div>
</div>

<style>
  .intro {
    position: fixed;
    inset: 0;
    z-index: 1000;
    display: grid;
    place-items: center;
    background: var(--base);
    color: var(--text);
    transition: opacity 380ms cubic-bezier(0.4, 0, 0.2, 1);
  }
  /* Everything holds on its first frame until the sound has started. */
  .intro:not(.go) :global(*) {
    animation-play-state: paused !important;
  }
  .intro.leaving {
    opacity: 0;
  }
  .skip {
    position: absolute;
    inset: 0;
    background: none;
    border: 0;
    padding: 0;
    cursor: default;
  }
  .stage {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--s4);
    pointer-events: none;
    transition: transform 380ms cubic-bezier(0.4, 0, 0.2, 1);
  }
  .leaving .stage {
    transform: translateY(-12px) scale(1.03);
  }

  /* The mark is the logo's own strokes drawn in the text colour, so dark on Light and light on Dark. */
  .mark {
    display: grid;
    place-items: center;
    width: 136px;
    height: 136px;
    border-radius: 30px;
    stroke: currentColor;
    animation: settle 900ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  /* The second logo keeps its cream tile and black strokes on both themes, as everywhere else. */
  .mark.cream {
    background: #f2ede2;
    stroke: #121110;
  }
  .mark path {
    stroke-dasharray: 1;
    stroke-dashoffset: 1;
    /* Hidden until its turn: a round cap draws a dot even on a stroke of no length. */
    opacity: 0;
    animation: draw 620ms cubic-bezier(0.65, 0, 0.35, 1) forwards;
  }
  .mark .s2 {
    animation-delay: 140ms;
  }
  .mark .s3 {
    animation-delay: 240ms;
    animation-duration: 340ms;
  }

  .bars {
    display: flex;
    align-items: flex-end;
    gap: 4px;
    height: 40px;
  }
  .bars span {
    width: 6px;
    border-radius: 3px;
    background: var(--raised);
    transform-origin: 50% 100%;
    transform: scaleY(0);
    animation: rise 560ms cubic-bezier(0.34, 1.5, 0.64, 1) forwards;
    animation-delay: calc(60ms + var(--i) * 16ms);
  }
  /* Lights on the sound's second stroke, at 0.26 s, then the glow settles to the plain amber. */
  .bars span.hot {
    animation:
      rise 560ms cubic-bezier(0.34, 1.5, 0.64, 1) forwards,
      light 700ms ease-out 260ms forwards;
    animation-delay: calc(60ms + var(--i) * 16ms), 260ms;
  }

  .name {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--s1);
  }
  .wordmark {
    font-weight: 800;
    font-size: 40px;
    line-height: 44px;
    letter-spacing: -0.035em;
    opacity: 0;
    animation: up 460ms cubic-bezier(0.2, 0.8, 0.2, 1) 380ms forwards;
  }
  .by {
    font-size: 14px;
    line-height: 20px;
    color: var(--dim);
    opacity: 0;
    animation: up 460ms cubic-bezier(0.2, 0.8, 0.2, 1) 540ms forwards;
  }

  @keyframes draw {
    from {
      opacity: 0;
    }
    6% {
      opacity: 1;
    }
    to {
      opacity: 1;
      stroke-dashoffset: 0;
    }
  }
  @keyframes settle {
    from {
      transform: scale(0.92);
      opacity: 0;
    }
    30% {
      opacity: 1;
    }
    to {
      transform: scale(1);
      opacity: 1;
    }
  }
  @keyframes rise {
    to {
      transform: scaleY(1);
    }
  }
  @keyframes light {
    0% {
      background: var(--raised);
      box-shadow: 0 0 0 0 transparent;
    }
    18% {
      background: var(--act);
      box-shadow: 0 0 18px 3px var(--act);
    }
    100% {
      background: var(--act);
      box-shadow: 0 0 0 0 transparent;
    }
  }
  @keyframes up {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
</style>
