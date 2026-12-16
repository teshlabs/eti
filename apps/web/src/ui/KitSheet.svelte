<script lang="ts">
  import Aura from "./Aura.svelte";
  import Chip from "./Chip.svelte";
  import GlassButton from "./GlassButton.svelte";
  import Header from "./Header.svelte";
  import Orb from "./Orb.svelte";
  import Pill from "./Pill.svelte";
  import PrimaryButton from "./PrimaryButton.svelte";
  import Progress from "./Progress.svelte";
  import StepDots from "./StepDots.svelte";
  import TabBar from "./TabBar.svelte";
  import Tile from "./Tile.svelte";
  import { rise, leave } from "./motion";

  /**
   * The screens of the design, built from the kit alone with the words of the reference pictures.
   * It is a fixture: it is how the kit is checked against the pictures, and nothing in the app uses it.
   */
  type Screen = "Main" | "LiveFix" | "LiveFeedback" | "Home" | "Setup";
  let { screen, theme }: { screen: Screen; theme: string } = $props();

  const main = [
    { label: "How loud", word: "Just right", at: 50 },
    { label: "The voice", word: "Clear", at: 56 },
    { label: "The band", word: "Balanced", at: 47 },
    { label: "Low end", word: "Right", at: 52 },
  ];
  const fix = [
    { label: "How loud", word: "Just right", at: 49, off: false },
    { label: "The voice", word: "Buried", at: 22, off: true },
    { label: "The band", word: "Keyboard high", at: 84, off: true },
    { label: "Low end", word: "Right", at: 52, off: false },
  ];
  const groups: [string, [string, number][]][] = [
    ["More voices", [["Backing voices", 2], ["Choir", 0]]],
    ["Drums", [["Kick", 1], ["Snare", 1], ["Hi-hat", 0], ["Toms", 0], ["Overheads", 2]]],
    ["Keys", [["Keyboard or piano", 1], ["Organ", 0]]],
    ["Strings", [["Electric guitar", 0], ["Acoustic guitar", 0], ["Bass guitar", 1], ["Violin", 0], ["Cello", 0]]],
    ["Brass and wind", [["Trumpet", 0], ["Saxophone", 0], ["Trombone", 0], ["Flute", 0]]],
    ["Percussion", [["Talking drum", 1], ["Congas", 0], ["Djembe", 0], ["Shekere", 0]]],
    ["Playback", [["Laptop", 0], ["Backing tracks", 0]]],
  ];
  const ramp = ["27%", "40%", "60%", "80%"];
  const bars = [22, 34, 48, 66, 88];
  const waiting = ["Loud", "Voice", "Band", "Low end"];
</script>

<div class="sheet k-screen" data-theme={theme}>
  <Aura strong={screen === "LiveFeedback"} />

  {#if screen === "Main"}
    <Header title="Main church" sub="Listening · 42 min" moment="Worship" />
    <section class="hero">
      <Orb check />
      <h1>Sounding good.</h1>
      <p>Everything is in its zone. Keep it there.</p>
    </section>
    <section class="tiles">
      {#each main as t (t.label)}<Tile label={t.label} word={t.word} at={t.at} />{/each}
    </section>
    <section class="g status">
      <span class="col"><span class="k-small">Feedback</span><span class="val">Calm</span></span>
      <span class="rule"></span>
      <span class="col right"><span class="k-small">Ears in the room</span><span class="val">Safe for 2 h 10 min</span></span>
    </section>
    <TabBar active="live" onselect={() => undefined} />
  {:else if screen === "LiveFix"}
    <Header title="Main church" sub="Listening · 43 min" moment="Worship" />
    <section class="g card" in:rise out:leave>
      <Pill>Do this now</Pill>
      <h1 class="fix">Reduce the keyboard a little.</h1>
      <p class="dim15">The keyboard is covering the voice.</p>
      <div class="well">
        <div class="cap fader"><span class="rail"></span><span class="k-sl cap cap-knob"></span></div>
        <div class="col"><span class="k-small">Where</span><span class="place">Channel 7, Keyboard</span><span class="how">The fader, down a finger-width</span></div>
      </div>
      <div class="two"><PrimaryButton size="fix">I did it</PrimaryButton><GlassButton>Show me where</GlassButton></div>
    </section>
    <section class="tiles compact">
      {#each fix as t (t.label)}<Tile compact label={t.label} word={t.word} at={t.at} off={t.off} />{/each}
    </section>
    <TabBar active="live" onselect={() => undefined} />
  {:else if screen === "LiveFeedback"}
    <Header title="Main church" sub="Listening · 51 min" moment="Speaking" />
    <section class="g card alarm">
      <div class="alarm-top">
        <Orb size={64} fast />
        <div class="col2"><span class="tag">Feedback</span><span class="reason">Ringing near 2.5 kHz, getting louder</span></div>
      </div>
      <h1 class="shout">Turn down the main voice now.</h1>
      <div class="ramp" aria-hidden="true">
        {#each bars as h, i (h)}<span class="cap rbar" class:hot={i === 4} style="height: {h}%; {i < 4 ? `background: color-mix(in srgb, var(--acc) ${ramp[i]}, transparent)` : ''}"></span>{/each}
        <span class="trend">+4 dB in 2 s</span>
      </div>
      <div class="well stack"><span class="k-small acc">Where</span><span class="place">Channel 1, Main voice</span><span class="how">The fader, down a clear step</span></div>
      <PrimaryButton size="feedback">I did it</PrimaryButton>
    </section>
    <p class="wait">Other readings wait until the ringing stops.</p>
    <section class="waiting">
      {#each waiting as w (w)}<div class="g wtile"><span class="wl">{w}</span><span class="ww">Waiting</span></div>{/each}
    </section>
    <TabBar active="live" onselect={() => undefined} />
  {:else if screen === "Home"}
    <header class="home-top">
      <span class="mark" aria-hidden="true">
        <svg width="22" height="22" viewBox="96 96 320 320" role="img" aria-label="Etí" fill="none" stroke="currentColor" stroke-width="28" stroke-linecap="round">
          <path d="M176 360V188a80 80 0 0 1 160 0v28" />
          <path d="M336 216c0 56-40 64-40 112a56 56 0 0 1-56 56" />
          <path d="M256 188v68" />
        </svg>
      </span>
      <GlassButton size="icon" label="About and settings" onclick={() => undefined}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
      </GlassButton>
    </header>
    <section class="home-church">
      <span class="k-small">Good evening, Daniel</span>
      <h1 class="home-title">Main church</h1>
      <p class="home-sub">Behringer XR18 · 11 inputs · room checked</p>
    </section>
    <div class="home-actions">
      <PrimaryButton size="start"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h3l3-7 4 14 3-9 2 2h3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>Start listening</PrimaryButton>
      <p class="home-caption">Put the phone where the people sit.</p>
    </div>
    <section class="g cap sunday">
      <div class="sunday-head"><span class="sunday-title">Before next Sunday</span><span class="k-small">From last service</span></div>
      <ol class="sunday-list">
        <li><span class="cap sunday-num">1</span>Ring out the main voice mic before service. It rang twice near 2.5 kHz.</li>
        <li><span class="cap sunday-num">2</span>Start the keyboard a little lower. It covered the voice in praise.</li>
      </ol>
    </section>
    <section class="home-setups">
      <span class="setups-label">Your setups</span>
      <button type="button" class="g cap setuprow">
        <span class="rowname"><span class="setup-name">Main church</span><span class="k-small">In use</span></span>
        <span class="dot" aria-hidden="true"></span>
      </button>
      <button type="button" class="g cap setuprow">
        <span class="rowname"><span class="setup-name">Youth hall</span><span class="k-small">Yamaha MG10XU · 6 inputs</span></span>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
      </button>
    </section>
    <TabBar active="live" onselect={() => undefined} />
  {:else}
    <header class="setup-head">
      <GlassButton size="icon" label="Back" onclick={() => undefined}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg></GlassButton>
      <StepDots step={1} />
      <span style="width: 44px"></span>
    </header>
    <section class="setup-title"><h1>What is on your stage?</h1><p>Tap what you have. Tap again for more than one.</p></section>
    <section class="g cap total"><span class="dim14">On your stage</span><span class="num big">10 inputs</span></section>
    <section class="chips">
      <div class="group"><span class="gl">Voices</span><Chip fixed name="Main voice" detail="pastor and lead" /></div>
      {#each groups as [name, items] (name)}
        <div class="group"><span class="gl">{name}</span><div class="wrap">{#each items as [n, c] (n)}<Chip name={n} count={c} label={n + (c > 0 ? `, ${c} added, tap to add another` : ", tap to add")} />{/each}</div></div>
      {/each}
    </section>
    <section class="g cap bar"><GlassButton size="ghost">Start over</GlassButton><PrimaryButton size="bar">Next: your mixer</PrimaryButton></section>
  {/if}
</div>

<style>
  .sheet {
    position: relative;
    width: 390px;
    height: 844px;
    box-sizing: border-box;
    background: var(--base);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    /* Only in this fixture: the real app's Shell is the whole (dark) viewport, so the tab bar's
       position: fixed is naturally fixed against it. Here each sheet is one of many sections on a
       plain page, so without a containing block of its own the bar would pin to the real page's
       background instead, and its glass would read the wrong colour behind it. */
    contain: layout;
  }
  h1 {
    margin: 0;
  }
  .hero {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 10px 20px 4px;
  }
  .hero h1 {
    margin: 8px 0 4px;
    font-size: 36px;
    font-weight: 700;
    letter-spacing: -0.035em;
  }
  .hero p {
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
  .tiles.compact {
    padding: 12px 16px 0;
  }
  .status {
    position: relative;
    margin: 10px 16px 0;
    border-radius: 24px;
    padding: 13px 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .col {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .col.right {
    text-align: right;
  }
  .k-small {
    font-size: 12px;
    color: var(--dim);
  }
  .k-small.acc {
    color: var(--acc);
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
  .card {
    position: relative;
    margin: 8px 16px 0;
    border-radius: 32px;
    padding: 22px 20px 20px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .fix {
    font-size: 34px;
    line-height: 1.08;
    font-weight: 700;
    letter-spacing: -0.035em;
  }
  .dim15 {
    margin: 0;
    font-size: 15px;
    color: var(--dim);
  }
  .well {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 14px;
    border-radius: 24px;
    background: var(--well);
    border: 1px solid var(--gb);
  }
  .well.stack {
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
  }
  .fader {
    box-sizing: content-box;
    position: relative;
    width: 36px;
    height: 96px;
    background: var(--cap);
    border: 1px solid var(--gb);
    display: flex;
    justify-content: center;
  }
  .fader .rail {
    position: absolute;
    top: 10px;
    bottom: 10px;
    width: 3px;
    border-radius: 2px;
    background: var(--track);
  }
  .cap-knob {
    position: absolute;
    top: 38px;
    width: 28px;
    height: 18px;
    background: var(--acc);
  }
  .place {
    font-size: 17px;
    font-weight: 600;
  }
  .how {
    font-size: 14px;
    color: var(--dim);
  }
  .two {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .alarm {
    background: var(--accSoft);
    border-color: color-mix(in srgb, var(--acc) 33%, transparent);
  }
  .alarm-top {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .col2 {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .tag {
    font-size: 13px;
    font-weight: 700;
    color: var(--acc);
  }
  .reason {
    font-size: 15px;
    color: var(--text);
  }
  .shout {
    font-size: 36px;
    line-height: 1.05;
    font-weight: 800;
    letter-spacing: -0.035em;
  }
  .ramp {
    display: flex;
    align-items: flex-end;
    gap: 5px;
    height: 40px;
  }
  .rbar {
    width: 10px;
  }
  .rbar.hot {
    background: var(--hot);
  }
  .trend {
    font-size: 13px;
    color: var(--text);
    margin-left: 8px;
    align-self: center;
  }
  .wait {
    position: relative;
    margin: 16px 20px 8px;
    font-size: 13px;
    color: var(--dim);
  }
  .waiting {
    position: relative;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
    padding: 0 16px;
    opacity: 0.45;
  }
  .wtile {
    border-radius: 20px;
    padding: 10px 8px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: center;
  }
  .wl {
    font-size: 11px;
    color: var(--dim);
  }
  .ww {
    font-size: 13px;
    font-weight: 600;
  }
  .home-top {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 16px 0;
  }
  .mark {
    width: 30px;
    height: 30px;
    border-radius: 9px;
    background: var(--brand-tile);
    color: var(--brand-mark);
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .home-church {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 18px 20px 0;
  }
  .home-title {
    margin: 0;
    font-size: 36px;
    line-height: 1.1;
    font-weight: 700;
    letter-spacing: -0.03em;
  }
  .home-sub {
    margin: 0;
    font-size: 14px;
    color: var(--dim);
  }
  .home-actions {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 18px 16px 0;
  }
  .home-caption {
    margin: 0;
    text-align: center;
    font-size: 13px;
    color: var(--dim);
  }
  .sunday {
    position: relative;
    margin: 16px 16px 0;
    border-radius: 28px;
    padding: 16px;
    display: flex;
    flex-direction: column;
  }
  .sunday-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
  }
  .sunday-title {
    font-size: 17px;
    font-weight: 700;
  }
  .sunday-list {
    margin: 12px 0 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .sunday-list li {
    display: flex;
    gap: 10px;
    font-size: 15px;
    line-height: 1.35;
  }
  .sunday-num {
    width: 24px;
    height: 24px;
    flex: none;
    background: var(--accSoft);
    color: var(--acc);
    font-size: 12px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .home-setups {
    position: relative;
    margin: 16px 16px 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .setups-label {
    font-size: 13px;
    font-weight: 500;
    color: var(--dim);
    padding: 0 6px;
  }
  .setuprow {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    min-height: 60px;
    padding: 0 16px;
    color: var(--text);
    font-family: inherit;
    letter-spacing: inherit;
    text-align: left;
    cursor: pointer;
  }
  .rowname {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1px;
    min-width: 0;
  }
  .setup-name {
    font-size: 15px;
    font-weight: 600;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--acc);
    flex: none;
  }
  .setup-head {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 16px 0;
  }
  .setup-title {
    position: relative;
    padding: 14px 20px 0;
  }
  .setup-title h1 {
    font-size: 32px;
    font-weight: 700;
    letter-spacing: -0.035em;
  }
  .setup-title p {
    margin: 6px 0 0;
    font-size: 14px;
    color: var(--dim);
  }
  .total {
    position: relative;
    margin: 12px 16px 4px;
    padding: 10px 18px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .dim14 {
    font-size: 14px;
    color: var(--dim);
  }
  .big {
    font-size: 20px;
    font-weight: 700;
  }
  .chips {
    position: relative;
    flex: 1;
    overflow: auto;
    scrollbar-width: none;
    padding: 6px 16px 110px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .group {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .gl {
    font-size: 13px;
    font-weight: 500;
    color: var(--dim);
  }
  .wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .bar {
    position: absolute;
    left: 16px;
    right: 16px;
    bottom: 22px;
    padding: 6px;
    display: flex;
    gap: 6px;
    background: var(--bar);
  }
</style>
