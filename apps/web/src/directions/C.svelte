<script lang="ts">
  /**
   * Direction C, "Notebook". Etí talks like the person who usually mixes, leaning over a volunteer's shoulder:
   * whole sentences, newest at the bottom where the thumb is, earlier ones fading above like a running log.
   * Calm paper and ink; terracotta asks for a hand; red takes the lower half for feedback.
   * Fraunces for what Etí says, Onest for everything else.
   */
  import { DATA, type ScreenId } from "./data";
  let { screen, theme }: { screen: ScreenId; theme: "Dark" | "Light" } = $props();
  const f = DATA.fix;
  const fb = DATA.feedback;
  const r = DATA.report;
  const log = [
    { t: "9:12", text: "Listening. Worship has started." },
    { t: "9:16", text: "Sounding good." },
    { t: "9:21", text: "The voice is getting buried." },
  ];
</script>

<div class="c" data-t={theme}>
  {#if screen === "welcome"}
    <div class="welcome">
      <p class="brand"><span class="ear" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 512 512" fill="none" stroke="currentColor" stroke-width="36" stroke-linecap="round"><path d="M176 360V188a80 80 0 0 1 160 0v28" /><path d="M336 216c0 56-40 64-40 112a56 56 0 0 1-56 56" /><path d="M256 188v68" /></svg>
      </span>Etí</p>
      <div class="hero">
        <h1>Good sound, one small move at a time.</h1>
        <p class="lede">Put the phone where the people sit. Etí listens, and tells you in plain words what to change on the mixer, then checks that it helped.</p>
      </div>
      <div class="actions">
        <button class="pill ink">Sign in with email</button>
        <button class="pill line"><span class="g">G</span>Continue with Google</button>
        <p class="small">New here? <u>Create an account</u> or <u>carry on without one</u>.</p>
      </div>
    </div>
  {:else if screen === "home"}
    <div class="home">
      <header class="top"><span class="brandsmall">Etí</span><span class="you">Grace</span></header>
      <h1 class="greet">Good morning, {DATA.person}.</h1>
      <p class="sub">{DATA.setup} at <u>{DATA.venue}</u> is nearly ready.</p>
      <ul class="list">
        {#each DATA.ready as item (item.label)}
          <li class:done={item.done}><span class="tick" aria-hidden="true">{#if item.done}<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2"><path d="M2.5 6.5l2.2 2.2L9.5 3.5" /></svg>{/if}</span><span>{item.label}</span><span class="when">{item.when}</span></li>
        {/each}
      </ul>
      <aside class="note"><span class="note-head">{DATA.lastService.when}</span>{DATA.lastService.line}</aside>
      <div class="grow"></div>
      <button class="pill ink tall">Start listening</button>
      <nav class="tabs">{#each ["Today", "Reports", "Learn", "You"] as t, i (t)}<span class:on={i === 0}>{t}</span>{/each}</nav>
    </div>
  {:else if screen === "live-fix"}
    <div class="live">
      <header class="top"><span class="state"><i aria-hidden="true"></i>Listening · {DATA.moment}</span><span class="endl">End</span></header>
      <ol class="log">
        {#each log as l (l.t)}<li><span class="t">{l.t}</span><span>{l.text}</span></li>{/each}
      </ol>
      <div class="grow"></div>
      <section class="now">
        <p class="now-head"><span>9:24 · Do this now</span><span>1 of 2</span></p>
        <p class="say">{f.instruction}</p>
        <p class="how"><b>{f.channel}, {f.input}.</b> The fader, down about two finger-widths <span class="mono">({f.amount})</span>.</p>
        <p class="whyc">{f.why}</p>
      </section>
      <p class="room">Loud enough. <span class="off">The voice is buried.</span> The low end is right. No feedback.</p>
      <div class="pills">
        <button class="pill act">I did it</button>
        <button class="pill line">Where?</button>
        <button class="pill line">Not right</button>
      </div>
    </div>
  {:else if screen === "live-feedback"}
    <div class="live">
      <header class="top"><span class="state"><i aria-hidden="true"></i>Listening · {DATA.moment}</span><span class="endl">End</span></header>
      <ol class="log faded">
        {#each log as l (l.t)}<li><span class="t">{l.t}</span><span>{l.text}</span></li>{/each}
      </ol>
      <div class="grow"></div>
      <section class="redsheet">
        <p class="now-head"><span>Feedback, right now</span></p>
        <p class="say big">{fb.instruction}</p>
        <p class="how"><b>{fb.channel}, {fb.input}.</b> Pull the fader down until the ringing stops.</p>
        <p class="ringline">Ringing near <span class="mono">{fb.hz}</span>, growing <span class="mono">{fb.growth.replace("+", "")}</span>.</p>
        <button class="pill white">I turned it down</button>
      </section>
    </div>
  {:else}
    <div class="report">
      <header class="top"><span class="endl">‹ Reports</span><span class="endl">Share</span></header>
      <p class="smallcaps">{r.time}</p>
      <h1 class="rtitle">Sunday, 14 December</h1>
      <p class="para">{r.verdict} Etí asked for <b>4 changes</b>; <b>3 helped</b>. It heard <b>2 rings</b> near 2.5 kHz and both were stopped within seconds. The room averaged <span class="mono">84 dB(A)</span>, right for worship.</p>
      <h2 class="h2">What changed</h2>
      <ol class="entries">
        {#each r.events as e (e.time)}<li><span class="t">{e.time}</span><span class="etext">{e.text}<span class="eres" class:good={e.good}>{e.result}</span></span></li>{/each}
      </ol>
      <h2 class="h2">Your ears</h2>
      <p class="para">The service used {r.ears}.</p>
    </div>
  {/if}
</div>

<style>
  .c {
    --base: #15130f;
    --surface: #1f1c17;
    --raised: #2b2720;
    --line: #3b352c;
    --text: #f2eadc;
    --dim: #b6ab99;
    --act: #f0a061;
    --onAct: #1e0f04;
    --actSoft: #f0a06124;
    --actText: #f3b27c;
    --good: #8fcf9c;
    --danger: #e8584a;
    --onDanger: #1a0503;
    --ink: #f2eadc;
    --onInk: #15130f;
    height: 100%;
    background: var(--base);
    color: var(--text);
    font-family: Onest, system-ui, sans-serif;
    font-size: 16px;
    line-height: 1.45;
    display: flex;
    flex-direction: column;
  }
  .c[data-t="Light"] {
    --base: #f6f1e7;
    --surface: #fffaf2;
    --raised: #ece4d5;
    --line: #e0d5c2;
    --text: #1e1a14;
    --dim: #5f5649;
    --act: #b9541f;
    --onAct: #fff8f0;
    --actSoft: #b9541f14;
    --actText: #9c4316;
    --good: #2d6a3c;
    --danger: #b3291b;
    --onDanger: #ffffff;
    --ink: #1e1a14;
    --onInk: #f6f1e7;
  }
  .c > div { flex: 1; display: flex; flex-direction: column; min-height: 0; padding: 18px 22px 0; }
  p, h1, h2, ol, ul { margin: 0; padding: 0; }
  .grow { flex: 1; }
  .mono { font-family: "Geist Mono", monospace; font-size: 0.9em; }
  button { font: inherit; color: inherit; }
  .pill { border: 0; min-height: 54px; border-radius: 999px; padding: 0 22px; font-weight: 650; font-size: 17px; display: inline-flex; align-items: center; justify-content: center; gap: 10px; }
  .pill.ink { background: var(--ink); color: var(--onInk); }
  .pill.line { background: none; border: 1.5px solid var(--line); }
  .pill.act { background: var(--act); color: var(--onAct); }
  .pill.white { background: var(--onDanger); color: var(--danger); width: 100%; min-height: 62px; font-size: 19px; margin-top: 18px; }
  .pill.tall { min-height: 66px; font-size: 19px; margin-bottom: 10px; }
  .g { width: 22px; height: 22px; border-radius: 50%; border: 1.5px solid currentColor; display: grid; place-items: center; font-size: 12px; font-weight: 800; }

  .welcome { padding-bottom: 26px !important; }
  .brand { display: flex; align-items: center; gap: 8px; font-family: Fraunces, serif; font-size: 22px; font-weight: 600; }
  .hero { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 18px; }
  .welcome h1 { font-family: Fraunces, serif; font-weight: 500; font-size: 42px; line-height: 1.06; letter-spacing: -0.02em; }
  .lede { color: var(--dim); font-size: 17px; }
  .actions { display: flex; flex-direction: column; gap: 10px; }
  .small { text-align: center; font-size: 15px; color: var(--dim); margin-top: 6px; }
  .small u { color: var(--text); text-underline-offset: 3px; }

  .top { display: flex; justify-content: space-between; align-items: center; min-height: 40px; font-size: 15px; }
  .brandsmall { font-family: Fraunces, serif; font-weight: 600; font-size: 20px; }
  .you { color: var(--dim); }
  .greet { font-family: Fraunces, serif; font-weight: 500; font-size: 36px; letter-spacing: -0.02em; line-height: 1.08; margin-top: 28px; }
  .sub { font-size: 18px; color: var(--dim); margin-top: 8px; }
  .sub u { color: var(--text); text-underline-offset: 3px; }
  .list { list-style: none; margin-top: 24px; }
  .list li { display: grid; grid-template-columns: 26px 1fr auto; gap: 10px; align-items: center; min-height: 46px; border-bottom: 1px dashed var(--line); }
  .tick { width: 20px; height: 20px; border-radius: 50%; border: 1.5px solid var(--dim); display: grid; place-items: center; font-size: 12px; }
  .done .tick { background: var(--good); border-color: var(--good); color: var(--base); }
  .when { font-size: 14px; color: var(--dim); }
  .note { margin-top: 22px; padding-left: 14px; border-left: 2px solid var(--line); font-size: 15px; color: var(--dim); display: flex; flex-direction: column; }
  .note-head { font-family: Fraunces, serif; font-size: 17px; color: var(--text); }
  .tabs { display: flex; justify-content: space-around; margin: 0 -22px; padding: 12px 0 16px; border-top: 1px solid var(--line); font-size: 14px; color: var(--dim); }
  .tabs .on { color: var(--text); font-weight: 650; }

  .state { display: inline-flex; align-items: center; gap: 8px; color: var(--dim); }
  .state i { width: 8px; height: 8px; border-radius: 50%; background: var(--good); }
  .endl { color: var(--dim); }
  .log { list-style: none; margin-top: 18px; display: flex; flex-direction: column; gap: 10px; }
  .log li { display: grid; grid-template-columns: 44px 1fr; font-family: Fraunces, serif; font-size: 19px; line-height: 1.3; color: var(--dim); }
  .log li:nth-child(1) { opacity: 0.45; }
  .log li:nth-child(2) { opacity: 0.7; }
  .log .t { font-family: "Geist Mono", monospace; font-size: 12px; padding-top: 5px; }
  .log.faded { opacity: 0.4; }
  .now { background: var(--actSoft); border-radius: 26px; padding: 18px 20px; display: flex; flex-direction: column; gap: 8px; border: 1.5px solid var(--act); }
  .now-head { display: flex; justify-content: space-between; font-size: 13px; font-weight: 650; color: var(--actText); }
  .say { font-family: Fraunces, serif; font-weight: 600; font-size: 31px; line-height: 1.1; letter-spacing: -0.015em; }
  .say.big { font-size: 34px; }
  .how { font-size: 16px; }
  .whyc { font-size: 15px; color: var(--dim); }
  .room { margin-top: 14px; font-size: 15px; color: var(--dim); }
  .room .off { color: var(--actText); font-weight: 600; }
  .pills { display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 8px; margin: 14px 0 18px; }
  .pills .pill { padding: 0 10px; }
  .redsheet { background: var(--danger); color: var(--onDanger); margin: 0 -22px; padding: 22px 22px 26px; border-radius: 30px 30px 0 0; display: flex; flex-direction: column; gap: 10px; }
  .redsheet .now-head { color: inherit; opacity: 0.85; }
  .ringline { font-size: 16px; opacity: 0.9; }

  .smallcaps { margin-top: 18px; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--dim); }
  .rtitle { font-family: Fraunces, serif; font-weight: 500; font-size: 34px; letter-spacing: -0.02em; line-height: 1.08; margin-top: 4px; }
  .para { margin-top: 14px; font-size: 17px; line-height: 1.5; }
  .para b { font-weight: 650; }
  .h2 { font-family: Fraunces, serif; font-weight: 600; font-size: 21px; margin-top: 22px; }
  .entries { list-style: none; margin-top: 6px; }
  .entries li { display: grid; grid-template-columns: 48px 1fr; padding: 9px 0; border-bottom: 1px dashed var(--line); }
  .entries .t { font-family: "Geist Mono", monospace; font-size: 12px; color: var(--dim); padding-top: 3px; }
  .etext { display: flex; flex-direction: column; font-size: 16px; }
  .eres { font-size: 14px; color: var(--dim); }
  .eres.good { color: var(--good); }
</style>
