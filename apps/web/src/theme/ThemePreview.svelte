<script lang="ts">
  import type { ThemeKey } from "./tokens";

  /**
   * A small picture of the Live screen in one theme, for the picker. It is a drawing, not the screen:
   * it is still, it takes no input and screen readers skip it. The words are samples so every theme
   * is shown with the same content.
   */
  let { theme }: { theme: ThemeKey } = $props();

  let width = $state(0);
  const scale = $derived(width / 390);

  const tiles = [
    { label: "How loud", word: "Just right", at: 50 },
    { label: "The voice", word: "Clear", at: 56 },
    { label: "The band", word: "Balanced", at: 47 },
    { label: "Low end", word: "Right", at: 52 },
  ];
</script>

<div class="frame" data-theme={theme} bind:clientWidth={width} aria-hidden="true">
  <div class="screen" style="transform: scale({scale})">
    <div class="blob a"></div>
    <div class="blob b"></div>
    <header>
      <div class="who">
        <svg width="30" height="30" viewBox="0 0 512 512"><rect width="512" height="512" rx="120" fill="#0e0e0c" /><g fill="none" stroke="#ecebe6" stroke-width="28" stroke-linecap="round"><path d="M176 360V188a80 80 0 0 1 160 0v28" /><path d="M336 216c0 56-40 64-40 112a56 56 0 0 1-56 56" /><path d="M256 188v68" /></g></svg>
        <div class="col"><span class="name">Main church</span><span class="sub">Listening · 42 min</span></div>
      </div>
      <span class="g pill"><span class="dot"></span>Worship</span>
    </header>
    <section class="hero">
      <div class="orb">
        <span class="ring"></span>
        <span class="core"></span>
        <svg width="56" height="56" viewBox="0 0 24 24" style="position: relative"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="var(--accText)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </div>
      <h1>Sounding good.</h1>
      <p>Everything is in its zone. Keep it there.</p>
    </section>
    <section class="tiles">
      {#each tiles as t (t.label)}
        <div class="g tile">
          <span class="label">{t.label}</span>
          <span class="word">{t.word}</span>
          <span class="track"><span class="zone"></span><span class="knob" style="left: {t.at}%"></span></span>
        </div>
      {/each}
    </section>
    <section class="g row">
      <span class="col2"><span class="label2">Feedback</span><span class="val">Calm</span></span>
      <span class="rule"></span>
      <span class="col2 right"><span class="label2">Ears in the room</span><span class="val">Safe for 2 h 10 min</span></span>
    </section>
    <nav class="g bar">
      <span class="item on">
        <svg width="22" height="22" viewBox="0 0 24 24"><path d="M3 12h3l3-7 4 14 3-9 2 2h3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>Live
      </span>
      <span class="item">
        <svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>Setup
      </span>
      <span class="item">
        <svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 5h7a3 3 0 0 1 3 3v11a2 2 0 0 0-2-2H4zM20 5h-4a3 3 0 0 0-3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>Learn
      </span>
      <span class="item">
        <svg width="22" height="22" viewBox="0 0 24 24"><path d="M5 20V10M10 20V4M15 20v-7M20 20v-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>Reports
      </span>
    </nav>
  </div>
</div>

<style>
  .frame {
    position: relative;
    width: 100%;
    aspect-ratio: 390 / 844;
    overflow: hidden;
    border-radius: 24px;
    background: var(--base);
    color: var(--text);
    font-family: Inter, "SF Pro Display", system-ui, sans-serif;
    letter-spacing: -0.01em;
    line-height: normal;
    font-variant-numeric: normal;
  }
  .screen {
    position: absolute;
    left: 0;
    top: 0;
    width: 390px;
    height: 844px;
    transform-origin: 0 0;
    overflow: hidden;
  }
  .g {
    background: linear-gradient(180deg, var(--g1), var(--g2));
    border: 1px solid var(--gb);
    box-shadow: inset 0 1px 0 var(--gh), 0 6px 18px var(--gs);
  }
  .blob {
    position: absolute;
    border-radius: 50%;
  }
  .blob.a {
    left: -120px;
    top: -140px;
    width: 460px;
    height: 460px;
    background: radial-gradient(circle, var(--blobA), transparent 68%);
  }
  .blob.b {
    right: -160px;
    top: 220px;
    width: 420px;
    height: 420px;
    background: radial-gradient(circle, var(--blobB), transparent 70%);
  }
  header {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 18px 8px;
  }
  .who {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .col {
    display: flex;
    flex-direction: column;
  }
  .name {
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
    border-radius: 999px;
    font-size: 13px;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--acc);
  }
  .hero {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 10px 20px 4px;
  }
  .orb {
    position: relative;
    width: 196px;
    height: 196px;
    display: flex;
    align-items: center;
    justify-content: center;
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
      radial-gradient(circle at 34% 30%, rgba(255, 255, 255, 0.28), rgba(255, 255, 255, 0) 22%),
      radial-gradient(circle at 50% 60%, var(--acc), var(--accDeep) 72%);
    box-shadow:
      0 0 34px var(--glow),
      inset 0 -10px 24px rgba(0, 0, 0, 0.18);
  }
  h1 {
    margin: 8px 0 4px;
    font-size: 36px;
    font-weight: 700;
    letter-spacing: -0.035em;
  }
  p {
    margin: 0;
    font-size: 15px;
    color: var(--dim);
    text-align: center;
  }
  .tiles {
    position: relative;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    padding: 18px 16px 0;
  }
  .tile {
    border-radius: 24px;
    padding: 14px 14px 15px;
    display: flex;
    flex-direction: column;
    gap: 9px;
  }
  .label {
    font-size: 12px;
    font-weight: 500;
    color: var(--dim);
  }
  .word {
    font-size: 19px;
    font-weight: 600;
    color: var(--text);
  }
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
  .knob {
    position: absolute;
    top: -3px;
    width: 14px;
    height: 14px;
    margin-left: -7px;
    border-radius: 50%;
    background: var(--acc);
    box-shadow: 0 0 0 3px var(--base);
  }
  .row {
    position: relative;
    margin: 10px 16px 0;
    border-radius: 24px;
    padding: 13px 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .col2 {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .col2.right {
    text-align: right;
  }
  .label2 {
    font-size: 12px;
    color: var(--dim);
  }
  .val {
    font-size: 15px;
    font-weight: 600;
  }
  .rule {
    width: 1px;
    align-self: stretch;
    background: var(--track);
  }
  .bar {
    position: absolute;
    left: 16px;
    right: 16px;
    bottom: 22px;
    display: flex;
    gap: 4px;
    padding: 6px;
    border-radius: 999px;
  }
  .item {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 7px 0;
    min-height: 44px;
    border-radius: 22px;
    color: var(--dim);
    font-size: 10.5px;
    font-weight: 600;
  }
  .item.on {
    background: var(--accSoft);
    color: var(--text);
  }
</style>
