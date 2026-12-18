<script lang="ts">
  /**
   * Direction B, "Desk". The screen mirrors the mixer the volunteer is standing at: a meter bridge across
   * the top, the channels that matter as small faders, and the one to touch lit with the move drawn on it.
   * More is visible at once; the eye finds the lit strip. Orange means act, red means ringing.
   * Inter Tight for words, Geist Mono for every number.
   */
  import { DATA, type ScreenId } from "./data";
  let { screen, theme }: { screen: ScreenId; theme: "Dark" | "Light" } = $props();
  const f = DATA.fix;
  const fb = DATA.feedback;
  const r = DATA.report;
  // A believable level trace for the report: a quiet start, the sermon dip, louder praise at the end.
  const trace = Array.from({ length: 60 }, (_, i) => 82 + 4 * Math.sin(i / 5) - (i > 22 && i < 40 ? 7 : 0) + (i > 46 ? 3 : 0) + ((i * 37) % 7) / 3);
  const tx = (i: number): number => 8 + (i / 59) * 304;
  const ty = (db: number): number => 100 - (db - 66) * 3.6;
  const spectrum = Array.from({ length: 48 }, (_, i) => {
    const base = 46 - i * 0.5 + 6 * Math.sin(i / 3.3);
    return i === 30 ? 92 : i === 29 || i === 31 ? 62 : base;
  });
</script>

{#snippet strip(s: { n: number; name: string; level: number; act: boolean }, tone: "act" | "danger", target: number)}
  <div class="strip" class:lit={s.act} class:danger={s.act && tone === "danger"}>
    <span class="n">{s.n}</span>
    <svg width="36" height="120" viewBox="0 0 36 120" aria-hidden="true">
      <rect x="15" y="4" width="6" height="112" rx="3" class="track" />
      {#if s.act}
        <rect x="4" y={4 + (1 - target) * 100} width="28" height="12" rx="3" class="ghost" />
        <path d={`M18 ${18 + (1 - s.level) * 100} V ${(1 - target) * 100}`} class="arrow" />
        <path d={`M13 ${-3 + (1 - target) * 100} l5 6 l5 -6`} class="arrow" />
      {/if}
      <rect x="4" y={4 + (1 - s.level) * 100} width="28" height="12" rx="3" class="cap" />
    </svg>
    <span class="sname">{s.name}</span>
  </div>
{/snippet}

<div class="b" data-t={theme}>
  {#if screen === "welcome"}
    <div class="welcome">
      <div class="bridge-art" aria-hidden="true">
        {#each Array.from({ length: 18 }, (_, i) => 0.35 + 0.55 * Math.abs(Math.sin(i * 1.7))) as h, i (i)}
          <span class="led"><span class="fill" style="height:{h * 100}%" class:hot={h > 0.85}></span></span>
        {/each}
      </div>
      <div class="intro">
        <p class="wordmark">ETÍ</p>
        <h1>Your second pair of ears at the desk.</h1>
        <p class="lede">The phone listens from the seats. You get one move at a time, on the control you already know.</p>
      </div>
      <div class="sheet">
        <button class="row"><span class="g">G</span><span>Continue with Google</span><span class="chev">›</span></button>
        <button class="row"><span class="ico">@</span><span>Sign in with email</span><span class="chev">›</span></button>
        <button class="row"><span class="ico">+</span><span>Create an account</span><span class="chev">›</span></button>
        <button class="guest">Continue without an account</button>
      </div>
    </div>
  {:else if screen === "home"}
    <div class="home">
      <header class="head">
        <div><p class="mono dim">{DATA.setup.toUpperCase()}</p><h1>{DATA.venue}</h1></div>
        <span class="avatar">G</span>
      </header>
      <div class="chips">
        {#each DATA.ready as item (item.label)}<span class="chip" class:done={item.done}>{item.done ? "●" : "○"} {item.label}</span>{/each}
      </div>
      <section class="panel">
        <p class="panel-head"><span>Inputs</span><span class="mono dim">9 channels</span></p>
        <div class="inputs">
          {#each [["1", "Main voice"], ["2", "Backing"], ["3", "Kit"], ["5", "Bass"], ["7", "Keys"], ["8", "Guitar"], ["9", "Pulpit"]] as [n, name] (n)}
            <span class="input"><span class="mono">{n}</span>{name}</span>
          {/each}
        </div>
      </section>
      <section class="panel">
        <p class="panel-head"><span>{DATA.lastService.when}</span><span class="mono dim">4 fixes</span></p>
        <p class="panel-body">{DATA.lastService.line}</p>
      </section>
      <div class="grow"></div>
      <button class="start"><span>Start listening</span><span class="meter" aria-hidden="true">{#each [0.3, 0.5, 0.4, 0.7, 0.6, 0.9, 0.5] as h, i (i)}<i style="height:{h * 22}px"></i>{/each}</span></button>
      <nav class="tabs">{#each ["Home", "Reports", "Learn", "You"] as t, i (t)}<span class:on={i === 0}>{t}</span>{/each}</nav>
    </div>
  {:else if screen === "live-fix"}
    <div class="live">
      <section class="bridge">
        <div class="bridge-row"><span class="mono big">84</span><span class="mono unit">dB(A)</span><span class="tag">{DATA.moment}</span><span class="tag calm">No feedback</span></div>
        <div class="meter-bar"><span class="zone" style="left:38%;width:28%"></span><span class="needle" style="left:56%"></span></div>
        <div class="zones">
          {#each [["Boom", 2.1], ["Warmth", 5.4], ["Body", 0], ["Clarity", -1], ["Air", -2]] as [name, dev] (name)}
            <div class="z"><span class="zbar" class:off={Math.abs(Number(dev)) > 4} style="height:{8 + Math.abs(Number(dev)) * 4}px;{Number(dev) < 0 ? 'top:50%' : 'bottom:50%'}"></span><span class="zname">{name}</span></div>
          {/each}
        </div>
      </section>
      <section class="ask">
        <p class="ask-label"><span>Do this now</span><span class="mono">1/2</span></p>
        <p class="instruction">{f.instruction}</p>
        <p class="detail"><span class="mono">CH {f.channel.replace("Channel ", "")}</span> {f.input}, {f.move.toLowerCase()} <span class="mono amt">{f.amount}</span></p>
      </section>
      <section class="strips">
        {#each DATA.strips as s (s.n)}{@render strip(s, "act", 0.6)}{/each}
      </section>
      <div class="buttons">
        <button class="btn act">I did it</button>
        <button class="btn">Where</button>
        <button class="btn">Wrong</button>
      </div>
      <p class="why">{f.why}</p>
    </div>
  {:else if screen === "live-feedback"}
    <div class="live fb">
      <section class="bridge red">
        <div class="bridge-row"><span class="mono big">{fb.hz.replace(" kHz", "")}</span><span class="mono unit">kHz</span><span class="tag ring">Ringing {fb.growth}</span></div>
        <svg class="spectrum" viewBox="0 0 320 110" preserveAspectRatio="none" aria-hidden="true">
          {#each spectrum as v, i (i)}<rect x={i * 6.66 + 1} y={110 - v} width="5" height={v} rx="1.5" class:peak={i === 30} />{/each}
        </svg>
        <p class="axis mono"><span>100 Hz</span><span>1 kHz</span><span>10 kHz</span></p>
      </section>
      <section class="ask">
        <p class="ask-label"><span>Act now</span></p>
        <p class="instruction">{fb.instruction}</p>
        <p class="detail"><span class="mono">CH 1</span> {fb.input}, pull the fader until it stops</p>
      </section>
      <section class="strips">
        {#each DATA.strips as s (s.n)}{@render strip({ ...s, act: s.n === 1 }, "danger", 0.4)}{/each}
      </section>
      <div class="buttons one"><button class="btn danger">I turned it down</button></div>
    </div>
  {:else}
    <div class="report">
      <header class="head">
        <div><p class="mono dim">{r.date.toUpperCase()} · {r.time}</p><h1>{r.title}</h1></div>
        <span class="share">Share</span>
      </header>
      <section class="chart">
        <svg viewBox="0 0 320 120" aria-hidden="true">
          <rect x="8" y={ty(90)} width="304" height={ty(78) - ty(90)} class="band" />
          <path d={trace.map((v, i) => `${i === 0 ? "M" : "L"}${tx(i).toFixed(1)} ${ty(v).toFixed(1)}`).join(" ")} class="line" />
          {#each [[8, "fix"], [17, "ring"], [26, "fix"], [36, "nochange"]] as [i, kind] (i)}
            <circle cx={tx(Number(i))} cy={ty(trace[Number(i)] ?? 80)} r="5" class={String(kind)} />
          {/each}
        </svg>
        <p class="axis mono"><span>9:00</span><span>10:00</span><span>11:12</span></p>
      </section>
      <section class="kpis">
        {#each r.stats as s (s.label)}<div><span class="mono kv">{s.value}</span><span class="kl">{s.label}, {s.note}</span></div>{/each}
      </section>
      <section class="table">
        {#each r.events as e (e.time)}
          <div class="tr"><span class="mono dim">{e.time}</span><span>{e.text}</span><span class="res" class:good={e.good}>{e.result}</span></div>
        {/each}
      </section>
      <p class="verdict">{r.verdict}</p>
    </div>
  {/if}
</div>

<style>
  .b {
    --base: #0b0d0e;
    --surface: #14181a;
    --raised: #1f2427;
    --line: #2a3034;
    --text: #e9edef;
    --dim: #9ba5ab;
    --act: #ff7a1a;
    --onAct: #170900;
    --actText: #ff9a4d;
    --good: #4fd18b;
    --danger: #ff4d4d;
    --onDanger: #170202;
    height: 100%;
    background: var(--base);
    color: var(--text);
    font-family: "Inter Tight", system-ui, sans-serif;
    font-size: 16px;
    line-height: 1.35;
    display: flex;
    flex-direction: column;
  }
  .b[data-t="Light"] {
    --base: #e8ebed;
    --surface: #f8f9fa;
    --raised: #dce0e3;
    --line: #c8ced2;
    --text: #0c0f11;
    --dim: #4b555b;
    --act: #ff7a1a;
    --onAct: #170900;
    --actText: #a84300;
    --good: #0f6f39;
    --danger: #b5261d;
    --onDanger: #ffffff;
  }
  .b > div { flex: 1; display: flex; flex-direction: column; min-height: 0; padding: 16px 16px 0; }
  p, h1 { margin: 0; }
  .mono { font-family: "Geist Mono", monospace; font-variant-numeric: tabular-nums; }
  .dim { color: var(--dim); }
  .grow { flex: 1; }
  button { font: inherit; color: inherit; }

  /* Welcome */
  .welcome { padding: 0 !important; }
  .bridge-art { display: flex; gap: 6px; padding: 28px 16px 0; height: 210px; align-items: flex-end; background: var(--surface); border-bottom: 1px solid var(--line); }
  .led { flex: 1; height: 150px; background: var(--raised); border-radius: 3px; position: relative; overflow: hidden; }
  .led .fill { position: absolute; left: 0; right: 0; bottom: 0; background: linear-gradient(var(--text), var(--text)); opacity: 0.85; background-image: repeating-linear-gradient(to top, var(--text) 0 5px, transparent 5px 7px); }
  .led .fill.hot { background-image: repeating-linear-gradient(to top, var(--act) 0 5px, transparent 5px 7px); }
  .intro { padding: 24px 16px 0; display: flex; flex-direction: column; gap: 10px; }
  .wordmark { font-weight: 800; letter-spacing: 0.18em; font-size: 14px; color: var(--actText); }
  .welcome h1 { font-size: 32px; line-height: 1.08; font-weight: 750; letter-spacing: -0.025em; }
  .lede { color: var(--dim); font-size: 16px; }
  .sheet { margin-top: auto; padding: 8px 16px 20px; display: flex; flex-direction: column; }
  .row { display: grid; grid-template-columns: 32px 1fr auto; align-items: center; gap: 12px; min-height: 56px; border: 0; border-top: 1px solid var(--line); background: none; text-align: left; font-weight: 600; font-size: 17px; }
  .g, .ico { width: 28px; height: 28px; border-radius: 8px; background: var(--raised); display: grid; place-items: center; font-weight: 800; font-size: 14px; }
  .chev { color: var(--dim); font-size: 22px; }
  .guest { border: 0; background: none; min-height: 48px; color: var(--dim); font-weight: 600; border-top: 1px solid var(--line); }

  /* Home */
  .head { display: flex; justify-content: space-between; align-items: flex-start; }
  .head .mono { font-size: 12px; letter-spacing: 0.06em; }
  .head h1 { font-size: 28px; font-weight: 750; letter-spacing: -0.025em; }
  .avatar { width: 38px; height: 38px; border-radius: 10px; background: var(--raised); display: grid; place-items: center; font-weight: 700; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 14px; }
  .chip { font-size: 13px; font-weight: 600; padding: 5px 10px; border-radius: 8px; background: var(--raised); color: var(--dim); }
  .chip.done { color: var(--good); }
  .panel { margin-top: 12px; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 12px; }
  .panel-head { display: flex; justify-content: space-between; font-weight: 650; font-size: 14px; margin-bottom: 8px; }
  .panel-head .mono { font-size: 12px; font-weight: 500; }
  .panel-body { font-size: 15px; }
  .inputs { display: flex; flex-wrap: wrap; gap: 6px; }
  .input { display: inline-flex; gap: 6px; align-items: center; font-size: 14px; padding: 6px 8px; border-radius: 6px; background: var(--raised); }
  .input .mono { color: var(--dim); font-size: 12px; }
  .start { border: 0; min-height: 64px; border-radius: 12px; background: var(--act); color: var(--onAct); font-weight: 750; font-size: 19px; display: flex; align-items: center; justify-content: space-between; padding: 0 18px; margin-bottom: 10px; }
  .meter { display: flex; gap: 3px; align-items: flex-end; height: 22px; }
  .meter i { width: 4px; background: var(--onAct); border-radius: 1px; opacity: 0.7; }
  .tabs { display: flex; justify-content: space-around; border-top: 1px solid var(--line); margin: 0 -16px; padding: 14px 0 16px; font-size: 13px; font-weight: 650; color: var(--dim); }
  .tabs .on { color: var(--text); }

  /* Live */
  .bridge { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 12px; }
  .bridge-row { display: flex; align-items: baseline; gap: 6px; }
  .big { font-size: 36px; font-weight: 600; letter-spacing: -0.04em; line-height: 1; }
  .unit { color: var(--dim); font-size: 13px; margin-right: auto; }
  .tag { font-size: 12px; font-weight: 650; padding: 4px 8px; border-radius: 6px; background: var(--raised); }
  .tag.calm { color: var(--good); }
  .meter-bar { position: relative; height: 8px; margin-top: 10px; border-radius: 4px; background: var(--raised); }
  .zone { position: absolute; top: 0; bottom: 0; background: color-mix(in srgb, var(--good) 35%, transparent); border-radius: 4px; }
  .needle { position: absolute; top: -4px; width: 3px; height: 16px; background: var(--text); border-radius: 2px; }
  .zones { display: grid; grid-template-columns: repeat(5, 1fr); margin-top: 12px; height: 64px; }
  .z { position: relative; border-left: 1px solid var(--line); }
  .z:first-child { border-left: 0; }
  .z::before { content: ""; position: absolute; left: 0; right: 0; top: 50%; border-top: 1px dashed var(--line); }
  .zbar { position: absolute; left: 30%; width: 40%; background: var(--dim); border-radius: 2px; }
  .zbar.off { background: var(--act); }
  .zname { position: absolute; bottom: -2px; left: 0; right: 0; text-align: center; font-size: 11px; color: var(--dim); }
  .ask { margin-top: 12px; border-left: 4px solid var(--act); padding: 2px 0 2px 12px; }
  .ask-label { display: flex; justify-content: space-between; font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--actText); }
  .instruction { font-size: 26px; font-weight: 750; letter-spacing: -0.02em; line-height: 1.12; margin-top: 4px; }
  .detail { margin-top: 6px; font-size: 15px; color: var(--dim); }
  .detail .mono { color: var(--text); font-size: 13px; }
  .amt { padding: 1px 6px; border-radius: 4px; background: var(--raised); }
  .strips { margin-top: 12px; display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; }
  .strip { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 0; border-radius: 10px; background: var(--surface); border: 1px solid var(--line); color: var(--dim); }
  .strip.lit { background: color-mix(in srgb, var(--act) 16%, var(--surface)); border-color: var(--act); color: var(--text); }
  .strip.danger { background: color-mix(in srgb, var(--danger) 18%, var(--surface)); border-color: var(--danger); }
  .n { font-family: "Geist Mono", monospace; font-size: 12px; }
  .sname { font-size: 13px; font-weight: 650; }
  .track { fill: currentColor; opacity: 0.3; }
  .cap { fill: currentColor; }
  .strip.lit .cap { fill: var(--text); }
  .ghost { fill: none; stroke: var(--act); stroke-width: 2; stroke-dasharray: 4 3; }
  .strip.danger .ghost { stroke: var(--danger); }
  .arrow { fill: none; stroke: var(--act); stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
  .strip.danger .arrow { stroke: var(--danger); }
  .buttons { display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 6px; margin-top: 12px; }
  .buttons.one { grid-template-columns: 1fr; }
  .btn { min-height: 56px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); font-weight: 700; font-size: 16px; }
  .btn.act { background: var(--act); color: var(--onAct); border: 0; font-size: 18px; }
  .btn.danger { background: var(--danger); color: var(--onDanger); border: 0; font-size: 19px; min-height: 64px; }
  .why { margin-top: 10px; font-size: 15px; color: var(--dim); }
  .bridge.red { border-color: var(--danger); background: color-mix(in srgb, var(--danger) 14%, var(--surface)); }
  .bridge.red .big { color: var(--danger); }
  .tag.ring { background: var(--danger); color: var(--onDanger); }
  .spectrum { width: 100%; height: 110px; margin-top: 10px; display: block; }
  .spectrum rect { fill: var(--dim); opacity: 0.5; }
  .spectrum rect.peak { fill: var(--danger); opacity: 1; }
  .axis { display: flex; justify-content: space-between; font-size: 11px; color: var(--dim); margin-top: 4px; }
  .fb .ask { border-color: var(--danger); }
  .fb .ask-label { color: var(--danger); }

  /* Report */
  .share { font-weight: 650; color: var(--actText); padding-top: 18px; }
  .chart { margin-top: 14px; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 10px; }
  .chart svg { width: 100%; height: 130px; display: block; }
  .band { fill: color-mix(in srgb, var(--good) 16%, transparent); }
  .line { fill: none; stroke: var(--text); stroke-width: 2; stroke-linejoin: round; }
  circle.fix { fill: var(--act); }
  circle.ring { fill: var(--danger); }
  circle.nochange { fill: var(--surface); stroke: var(--dim); stroke-width: 2; }
  .kpis { display: grid; grid-template-columns: repeat(3, 1fr); margin-top: 12px; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  .kpis div { padding: 10px; display: flex; flex-direction: column; border-left: 1px solid var(--line); }
  .kpis div:first-child { border-left: 0; }
  .kv { font-size: 28px; font-weight: 600; letter-spacing: -0.03em; }
  .kl { font-size: 12px; color: var(--dim); }
  .table { margin-top: 12px; }
  .tr { display: grid; grid-template-columns: 44px 1fr auto; gap: 8px; align-items: center; min-height: 46px; border-top: 1px solid var(--line); font-size: 14px; }
  .tr .mono { font-size: 12px; }
  .res { font-size: 12px; font-weight: 650; color: var(--dim); }
  .res.good { color: var(--good); }
  .verdict { margin-top: 12px; font-size: 15px; color: var(--dim); }
</style>
