<script lang="ts">
  /**
   * Direction A, "Cue card". The phone is a cue card held up to a volunteer: one card fills the screen and
   * says the one thing to do, in type big enough to read at arm's length, with a drawing of the move on the
   * real control. Amber is the only colour that asks for a hand on the desk; red takes the whole screen for
   * feedback. Bricolage Grotesque for words, Geist Mono for readings.
   */
  import { DATA, type ScreenId } from "./data";
  let { screen, theme }: { screen: ScreenId; theme: "Dark" | "Light" } = $props();
  const f = DATA.fix;
  const fb = DATA.feedback;
  const r = DATA.report;
</script>

{#snippet fader(fromPct: number, toPct: number, tone: "act" | "danger")}
  <!-- A fader drawn as on the desk: the track, the cap where it is, and a ghost cap where it should go. -->
  <svg class="fader {tone}" width="56" height="132" viewBox="0 0 56 132" aria-hidden="true">
    {#each [0, 1, 2, 3, 4, 5, 6] as i (i)}<line x1="8" x2="16" y1={10 + i * 18} y2={10 + i * 18} class="tick" />{/each}
    <rect x="25" y="6" width="6" height="120" rx="3" class="track" />
    <rect x="12" y={6 + (1 - toPct) * 108} width="32" height="14" rx="4" class="ghost" />
    <path d={`M28 ${22 + (1 - fromPct) * 108} V ${2 + (1 - toPct) * 108}`} class="arrow" />
    <path d={`M22 ${-4 + (1 - toPct) * 108} l6 7 l6 -7`} class="arrow" />
    <rect x="12" y={6 + (1 - fromPct) * 108} width="32" height="14" rx="4" class="cap" />
  </svg>
{/snippet}

{#snippet tabs(active: string)}
  <nav class="tabs" aria-label="Main">
    {#each [["home", "Home", "M4 11l8-7 8 7v9h-5v-6H9v6H4z"], ["reports", "Reports", "M6 3h9l4 4v14H6zM9 11h7M9 15h7"], ["learn", "Learn", "M4 6c3-1.5 6-1.5 8 0 2-1.5 5-1.5 8 0v13c-3-1.5-6-1.5-8 0-2-1.5-5-1.5-8 0z"], ["you", "You", "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6"]] as [id, label, d] (id)}
      <span class="tab" class:on={active === id}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path {d} /></svg>
        {label}
      </span>
    {/each}
  </nav>
{/snippet}

<div class="a" data-t={theme} data-screen={screen}>
  {#if screen === "welcome"}
    <div class="welcome">
      <div class="brandrow"><span class="mark">Etí</span><span class="by">by Tesh Labs</span></div>
      <div class="hero">
        <div class="bars" aria-hidden="true">
          {#each [0.3, 0.5, 0.8, 0.55, 1, 0.7, 0.4, 0.65, 0.9, 0.5, 0.35, 0.6, 0.45, 0.25] as h, i (i)}<span style="height:{h * 64}px" class:hot={i === 4}></span>{/each}
        </div>
        <h1>Hear the room from the seats.</h1>
        <p class="lede">Etí listens where your congregation sits and tells you the one thing to change on the mixer.</p>
      </div>
      <div class="actions">
        <button class="btn google"><span class="g">G</span>Continue with Google</button>
        <button class="btn primary">Sign in with email</button>
        <button class="btn outline">Create an account</button>
        <button class="btn text">Continue without an account</button>
      </div>
    </div>
  {:else if screen === "home"}
    <div class="home">
      <header class="topbar">
        <span class="mark small">Etí</span>
        <span class="avatar" aria-label="You">G</span>
      </header>
      <button class="venue">
        <span class="kicker">{DATA.setup}</span>
        <span class="venue-name">{DATA.venue}<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 8l5 5 5-5" /></svg></span>
      </button>
      <section class="ready">
        <h2 class="label">Before you start</h2>
        {#each DATA.ready as item (item.label)}
          <div class="ready-row">
            <span class="check" class:done={item.done}>{#if item.done}<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>{/if}</span>
            <span class="ready-label">{item.label}</span>
            <span class="ready-when">{item.when}</span>
          </div>
        {/each}
      </section>
      <section class="last">
        <h2 class="label">{DATA.lastService.when}</h2>
        <p>{DATA.lastService.line}</p>
      </section>
      <div class="grow"></div>
      <button class="start"><span class="pulse" aria-hidden="true"></span>Start listening</button>
      {@render tabs("home")}
    </div>
  {:else if screen === "live-fix"}
    <div class="live">
      <header class="livebar">
        <span class="on"><span class="dot" aria-hidden="true"></span>Listening</span>
        <span class="moment">{DATA.moment}</span>
        <span class="end">End</span>
      </header>
      <section class="cue">
        <div class="cue-top"><span class="label dark">Do this now</span><span class="label dark">1 of 2</span></div>
        <p class="instruction">{f.instruction}</p>
        <div class="where">
          {@render fader(0.72, 0.6, "act")}
          <div class="where-text">
            <span class="chan">{f.channel}</span>
            <span class="input">{f.input}</span>
            <span class="move">{f.move}</span>
            <span class="amount">{f.amount}</span>
          </div>
        </div>
      </section>
      <p class="why">{f.why}</p>
      <div class="cue-actions">
        <button class="btn primary big">I did it</button>
        <div class="pair"><button class="btn outline">Show me where</button><button class="btn text">That's wrong</button></div>
      </div>
      <section class="room">
        {#each DATA.room as row (row.name)}
          <div class="room-cell" class:off={row.off}><span class="room-name">{row.name}</span><span class="room-word">{row.word}</span></div>
        {/each}
      </section>
      <p class="watch"><span>Feedback watch</span><span class="calm">Calm</span></p>
    </div>
  {:else if screen === "live-feedback"}
    <div class="alarm">
      <header class="livebar">
        <span class="on"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2h8l6 6v8l-6 6H8l-6-6V8z" fill="currentColor" /><path d="M12 7v6M12 16.5v.5" stroke="var(--danger)" stroke-width="2.6" stroke-linecap="round" /></svg>Feedback</span>
        <span class="end">End</span>
      </header>
      <p class="hz">{fb.hz}</p>
      <p class="growth">Ringing, {fb.growth}</p>
      <p class="instruction">{fb.instruction}</p>
      <div class="where">
        {@render fader(0.75, 0.42, "danger")}
        <div class="where-text">
          <span class="chan">{fb.channel}</span>
          <span class="input">{fb.input}</span>
          <span class="move">Pull the fader down until the ringing stops</span>
        </div>
      </div>
      <div class="grow"></div>
      <button class="btn stop">I turned it down</button>
      <p class="after">Then cut {fb.slider} on the graphic EQ, if you have one.</p>
    </div>
  {:else}
    <div class="report">
      <header class="topbar">
        <span class="back"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></span>
        <span class="share">Share</span>
      </header>
      <p class="label">{r.date}, {r.time}</p>
      <h1 class="report-title">{r.title}</h1>
      <p class="verdict">{r.verdict}</p>
      <section class="stats">
        {#each r.stats as s (s.label)}
          <div class="stat"><span class="stat-value">{s.value}</span><span class="stat-label">{s.label}</span><span class="stat-note">{s.note}</span></div>
        {/each}
      </section>
      <section class="events">
        <h2 class="label">What Etí asked for</h2>
        {#each r.events as e (e.time)}
          <div class="event">
            <span class="time">{e.time}</span>
            <span class="event-text">{e.text}</span>
            <span class="result" class:good={e.good}>{e.result}</span>
          </div>
        {/each}
      </section>
      <section class="moments">
        <h2 class="label">The service</h2>
        <div class="split" aria-hidden="true">{#each r.moments as m, i (m.name)}<span style="flex:{m.share}" class="seg s{i}"></span>{/each}</div>
        <p class="legend">{#each r.moments as m, i (m.name)}<span><i class="seg s{i}"></i>{m.name} {Math.round(m.share * 100)}%</span>{/each}</p>
      </section>
      <p class="ears"><span>Ears</span><span>{r.ears}</span></p>
    </div>
  {/if}
</div>

<style>
  .a {
    --base: #0f0f0e;
    --surface: #1b1a18;
    --raised: #27251f;
    --line: #36332c;
    --text: #f3eee4;
    --dim: #b1a99c;
    --act: #ffb23e;
    --onAct: #1b1305;
    --actDim: #5c3d0b;
    --good: #72d49c;
    --goodSoft: #72d49c22;
    --danger: #ff5c4d;
    --onDanger: #160403;
    --inverse: #f3eee4;
    --onInverse: #12110f;
    height: 100%;
    background: var(--base);
    color: var(--text);
    font-family: "Bricolage Grotesque", system-ui, sans-serif;
    font-size: 17px;
    line-height: 1.4;
    font-variant-numeric: tabular-nums;
    display: flex;
    flex-direction: column;
  }
  .a[data-t="Light"] {
    --base: #f3efe7;
    --surface: #fffdf9;
    --raised: #e9e3d7;
    --line: #dcd4c5;
    --text: #16140f;
    --dim: #5b564c;
    --act: #ffb23e;
    --onAct: #1b1305;
    --actDim: #8a5a0c;
    --good: #16713f;
    --goodSoft: #16713f18;
    --danger: #c4311f;
    --onDanger: #ffffff;
    --inverse: #16140f;
    --onInverse: #f3efe7;
  }
  .a > div {
    flex: 1;
    display: flex;
    flex-direction: column;
    padding: 20px 20px 0;
    min-height: 0;
  }
  p, h1, h2 { margin: 0; }
  .label {
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--dim);
  }
  .label.dark { color: var(--onAct); opacity: 0.72; }
  .grow { flex: 1; }
  .btn {
    font: inherit;
    font-weight: 600;
    font-size: 17px;
    min-height: 52px;
    border-radius: 16px;
    border: 0;
    padding: 0 20px;
    width: 100%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    color: var(--text);
    background: none;
  }
  .btn.primary { background: var(--inverse); color: var(--onInverse); }
  .btn.outline { border: 1.5px solid var(--line); }
  .btn.text { min-height: 44px; color: var(--dim); }
  .btn.google { background: var(--surface); border: 1.5px solid var(--line); }
  .g { width: 24px; height: 24px; border-radius: 50%; background: var(--text); color: var(--base); font-size: 14px; font-weight: 800; display: grid; place-items: center; }
  .mark { font-weight: 800; font-size: 22px; letter-spacing: -0.02em; }

  /* Welcome: the words are the picture. */
  .welcome { padding-bottom: 24px !important; }
  .brandrow { display: flex; align-items: baseline; justify-content: space-between; }
  .by { font-size: 13px; color: var(--dim); }
  .hero { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 20px; }
  .bars { display: flex; align-items: flex-end; gap: 5px; height: 64px; }
  .bars span { width: 8px; border-radius: 4px; background: var(--raised); }
  .bars span.hot { background: var(--act); }
  .welcome h1 { font-size: 44px; line-height: 1.02; font-weight: 750; letter-spacing: -0.035em; }
  .lede { font-size: 18px; color: var(--dim); max-width: 30ch; }
  .actions { display: flex; flex-direction: column; gap: 10px; }

  /* Home */
  .topbar { display: flex; align-items: center; justify-content: space-between; min-height: 44px; }
  .avatar { width: 40px; height: 40px; border-radius: 50%; background: var(--raised); display: grid; place-items: center; font-weight: 700; }
  .venue { all: unset; display: flex; flex-direction: column; gap: 2px; margin: 24px 0 28px; }
  .kicker { font-size: 15px; color: var(--dim); font-weight: 500; }
  .venue-name { font-size: 34px; font-weight: 750; letter-spacing: -0.03em; line-height: 1.05; display: inline-flex; align-items: center; gap: 6px; }
  .ready { display: flex; flex-direction: column; gap: 4px; }
  .ready .label { margin-bottom: 6px; }
  .ready-row { display: grid; grid-template-columns: 28px 1fr auto; align-items: center; gap: 12px; min-height: 48px; border-top: 1px solid var(--line); }
  .check { width: 26px; height: 26px; border-radius: 50%; border: 1.5px solid var(--dim); display: grid; place-items: center; }
  .check.done { border: 0; background: var(--good); color: var(--base); }
  .ready-label { font-weight: 600; }
  .ready-when { font-size: 14px; color: var(--dim); }
  .last { margin-top: 24px; padding: 16px; border-radius: 18px; background: var(--surface); display: flex; flex-direction: column; gap: 6px; }
  .last p { font-size: 16px; }
  .start { all: unset; box-sizing: border-box; min-height: 76px; border-radius: 22px; background: var(--act); color: var(--onAct); font-size: 22px; font-weight: 750; display: flex; align-items: center; justify-content: center; gap: 14px; margin-bottom: 12px; }
  .pulse { width: 14px; height: 14px; border-radius: 50%; background: var(--onAct); box-shadow: 0 0 0 6px color-mix(in srgb, var(--onAct) 18%, transparent); }
  .tabs { display: flex; justify-content: space-around; border-top: 1px solid var(--line); margin: 0 -20px; padding: 8px 0 12px; background: var(--base); }
  .tab { display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 12px; font-weight: 600; color: var(--dim); min-width: 64px; }
  .tab.on { color: var(--text); }

  /* Live */
  .livebar { display: flex; align-items: center; gap: 10px; min-height: 44px; font-weight: 600; font-size: 15px; }
  .on { display: inline-flex; align-items: center; gap: 8px; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--good); box-shadow: 0 0 0 4px var(--goodSoft); }
  .moment { padding: 4px 12px; border-radius: 99px; background: var(--raised); font-size: 14px; }
  .end { margin-left: auto; color: var(--dim); padding: 10px 0 10px 12px; }
  .cue { margin-top: 14px; background: var(--act); color: var(--onAct); border-radius: 28px; padding: 18px 20px 20px; display: flex; flex-direction: column; gap: 12px; }
  .cue-top { display: flex; justify-content: space-between; }
  .instruction { font-size: 34px; line-height: 1.06; font-weight: 750; letter-spacing: -0.03em; }
  .where { display: flex; gap: 16px; align-items: center; }
  .where-text { display: flex; flex-direction: column; gap: 2px; }
  .chan { font-size: 14px; font-weight: 600; opacity: 0.75; }
  .input { font-size: 22px; font-weight: 750; letter-spacing: -0.02em; }
  .move { font-size: 16px; font-weight: 500; }
  .amount { margin-top: 6px; align-self: flex-start; font-family: "Geist Mono", monospace; font-size: 15px; font-weight: 600; padding: 3px 10px; border-radius: 8px; background: color-mix(in srgb, var(--onAct) 12%, transparent); }
  .fader .tick { stroke: currentColor; stroke-width: 1.5; opacity: 0.35; }
  .fader .track { fill: currentColor; opacity: 0.25; }
  .fader .cap { fill: currentColor; }
  .fader .ghost { fill: none; stroke: currentColor; stroke-width: 2; stroke-dasharray: 4 3; }
  .fader .arrow { fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
  .why { margin: 14px 4px 0; font-size: 17px; color: var(--dim); }
  .cue-actions { margin-top: 16px; display: flex; flex-direction: column; gap: 8px; }
  .btn.big { min-height: 64px; font-size: 20px; border-radius: 20px; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .room { margin-top: 18px; display: grid; grid-template-columns: 1fr 1fr; gap: 1px; background: var(--line); border-radius: 16px; overflow: hidden; }
  .room-cell { background: var(--surface); padding: 10px 14px; display: flex; flex-direction: column; }
  .room-name { font-size: 13px; color: var(--dim); }
  .room-word { font-size: 16px; font-weight: 650; }
  .room-cell.off .room-word { color: var(--act); }
  .a[data-t="Light"] .room-cell.off .room-word { color: var(--actDim); }
  .watch { display: flex; justify-content: space-between; margin-top: 12px; font-size: 14px; color: var(--dim); }
  .calm { color: var(--text); font-weight: 600; }

  /* Feedback: the whole screen is the alarm. */
  .alarm { background: var(--danger); color: var(--onDanger); padding-bottom: 24px !important; }
  .alarm .end { color: inherit; opacity: 0.8; }
  .hz { margin-top: 36px; font-family: "Geist Mono", monospace; font-size: 72px; font-weight: 600; letter-spacing: -0.04em; line-height: 1; }
  .growth { margin-top: 8px; font-size: 17px; font-weight: 600; opacity: 0.8; }
  .alarm .instruction { margin-top: 28px; font-size: 38px; }
  .alarm .where { margin-top: 24px; }
  .btn.stop { min-height: 72px; font-size: 21px; border-radius: 22px; background: var(--onDanger); color: var(--danger); }
  .after { margin-top: 12px; font-size: 15px; opacity: 0.85; text-align: center; }

  /* Report */
  .report { gap: 0; }
  .share { font-weight: 600; }
  .report .label { margin-top: 18px; }
  .report-title { font-size: 34px; font-weight: 750; letter-spacing: -0.03em; line-height: 1.05; margin-top: 4px; }
  .verdict { margin-top: 12px; font-size: 20px; line-height: 1.3; }
  .stats { margin-top: 20px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .stat { background: var(--surface); border-radius: 18px; padding: 14px; display: flex; flex-direction: column; }
  .stat-value { font-family: "Geist Mono", monospace; font-size: 32px; font-weight: 600; letter-spacing: -0.03em; line-height: 1.1; }
  .stat-label { font-weight: 650; font-size: 15px; }
  .stat-note { font-size: 13px; color: var(--dim); }
  .events { margin-top: 22px; display: flex; flex-direction: column; }
  .events .label { margin: 0 0 6px; }
  .event { display: grid; grid-template-columns: 44px 1fr auto; gap: 10px; align-items: center; min-height: 48px; border-top: 1px solid var(--line); font-size: 15px; }
  .time { font-family: "Geist Mono", monospace; font-size: 13px; color: var(--dim); }
  .result { font-size: 13px; font-weight: 600; padding: 3px 10px; border-radius: 99px; background: var(--raised); color: var(--dim); }
  .result.good { background: var(--goodSoft); color: var(--good); }
  .moments { margin-top: 18px; }
  .moments .label { margin: 0 0 8px; }
  .split { display: flex; gap: 3px; height: 12px; }
  .seg { border-radius: 4px; display: inline-block; }
  .s0 { background: var(--text); }
  .s1 { background: var(--dim); }
  .s2 { background: var(--act); }
  .s3 { background: var(--raised); }
  .legend { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 13px; color: var(--dim); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .legend .seg { width: 10px; height: 10px; }
  .ears { display: flex; justify-content: space-between; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--line); font-size: 15px; }
  .ears span:first-child { color: var(--dim); }
</style>
