// The style sheet the three pages share, inlined into each so a page is one request on a slow connection.
export const launchCss = String.raw`/* Shared by the tester, review and inbox pages. Colours are Etí's Dark theme (apps/web/src/theme). */
@font-face {
  font-family: "Bricolage Grotesque";
  font-weight: 200 800;
  font-display: swap;
  src: url("/l/bricolage.woff2") format("woff2");
}
@font-face {
  font-family: "Geist Mono";
  font-weight: 100 900;
  font-display: swap;
  src: url("/l/geist-mono.woff2") format("woff2");
}
:root {
  color-scheme: dark;
  --base: #0f0f0e;
  --surface: #1b1a18;
  --raised: #27251f;
  --line: #36332c;
  --text: #f3eee4;
  --dim: #b1a99c;
  --faint: #a39b8e;
  --accent: #ffb23e;
  --onAccent: #1b1305;
  --accentSoft: #ffb23e24;
  --good: #72d49c;
  --danger: #ff6a5c;
  --ease: cubic-bezier(0.22, 1, 0.36, 1);
  --mono: "Geist Mono", ui-monospace, monospace;
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; scroll-behavior: smooth; }
body {
  margin: 0;
  min-height: 100dvh;
  background: var(--base);
  color: var(--text);
  font: 17px/1.55 "Bricolage Grotesque", system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
  overflow-x: hidden;
}
a { color: inherit; }
img, svg { display: block; }
.wrap { width: min(100% - 40px, 1120px); margin-inline: auto; }

/* A slow amber light behind the page, the one colour that means "act on this". */
.glow {
  position: fixed; inset: -20vmax; z-index: -1; pointer-events: none;
  background:
    radial-gradient(40vmax 30vmax at 75% 10%, #ffb23e1f, transparent 70%),
    radial-gradient(35vmax 30vmax at 10% 60%, #ffb23e10, transparent 70%);
  animation: drift 24s var(--ease) infinite alternate;
}
@keyframes drift { to { transform: translate3d(-4vmax, 3vmax, 0) scale(1.08); } }
.grain {
  position: fixed; inset: 0; z-index: -1; pointer-events: none; opacity: 0.05;
  background-image: radial-gradient(#fff 0.5px, transparent 0.6px);
  background-size: 3px 3px;
}

/* Top bar */
.bar { position: sticky; top: 0; z-index: 10; backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px); background: #0f0f0ecc; border-bottom: 1px solid #36332c80; }
.bar .wrap { display: flex; align-items: center; justify-content: space-between; height: 64px; gap: 16px; }
.brand { display: flex; align-items: center; gap: 10px; text-decoration: none; font-weight: 700; font-size: 20px; letter-spacing: -0.01em; }
.brand small { font: 500 12px/1 var(--mono); color: var(--faint); letter-spacing: 0.04em; margin-left: 2px; }
.pill { font: 500 12px/1 var(--mono); letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent); border: 1px solid #ffb23e55; background: var(--accentSoft); padding: 8px 12px; border-radius: 999px; white-space: nowrap; }

/* The ear mark, drawn stroke by stroke on load */
.mark { border-radius: 24%; background: var(--raised); box-shadow: inset 0 0 0 1px var(--line); }
.mark path { fill: none; stroke: var(--text); stroke-width: 28; stroke-linecap: round; stroke-dasharray: 600; stroke-dashoffset: 600; animation: draw 1.4s var(--ease) forwards; }
.mark path:nth-child(2) { animation-delay: 0.25s; }
.mark path:nth-child(3) { animation-delay: 0.5s; }
@keyframes draw { to { stroke-dashoffset: 0; } }

/* Type */
.eyebrow { font: 500 12px/1.2 var(--mono); letter-spacing: 0.12em; text-transform: uppercase; color: var(--accent); display: inline-flex; align-items: center; gap: 10px; }
.eyebrow::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 0 #ffb23e80; animation: pulse 2s ease-out infinite; }
@keyframes pulse { 70% { box-shadow: 0 0 0 10px #ffb23e00; } 100% { box-shadow: 0 0 0 0 #ffb23e00; } }
h1 { font-size: clamp(40px, 7.4vw, 76px); line-height: 1; letter-spacing: -0.035em; font-weight: 700; margin: 20px 0 20px; text-wrap: balance; }
h1 em { font-style: normal; color: var(--accent); }
h2 { font-size: clamp(30px, 4.6vw, 48px); line-height: 1.05; letter-spacing: -0.03em; font-weight: 700; margin: 12px 0 16px; text-wrap: balance; }
h3 { font-size: 21px; line-height: 1.25; letter-spacing: -0.01em; font-weight: 650; margin: 0 0 6px; }
.lede { font-size: clamp(18px, 2.2vw, 21px); line-height: 1.5; color: var(--dim); max-width: 34em; margin: 0; }
p { color: var(--dim); }
.mono { font-family: var(--mono); }

/* Buttons */
.cta { display: flex; flex-wrap: wrap; align-items: center; gap: 14px 20px; margin-top: 32px; }
.btn {
  position: relative; overflow: hidden; display: inline-flex; align-items: center; justify-content: center; gap: 12px;
  min-height: 56px; padding: 0 28px; border-radius: 16px; border: 0; cursor: pointer;
  background: var(--accent); color: var(--onAccent); font: 650 18px/1 "Bricolage Grotesque", system-ui, sans-serif; text-decoration: none;
  box-shadow: 0 10px 30px -10px #ffb23e88, inset 0 -2px 0 #0000002a;
  transition: transform 0.25s var(--ease), box-shadow 0.25s var(--ease);
  -webkit-tap-highlight-color: transparent;
}
.btn::after {
  content: ""; position: absolute; inset: 0; transform: translateX(-120%);
  background: linear-gradient(100deg, transparent 20%, #ffffff66 50%, transparent 80%);
  animation: sheen 4.5s 1.5s ease-in-out infinite;
}
@keyframes sheen { 0%, 70% { transform: translateX(-120%); } 100% { transform: translateX(120%); } }
.btn:hover { transform: translateY(-2px); box-shadow: 0 16px 40px -12px #ffb23eaa, inset 0 -2px 0 #0000002a; }
.btn:active { transform: scale(0.98); }
.btn:focus-visible, .ghost:focus-visible, .link:focus-visible { outline: 3px solid var(--text); outline-offset: 3px; }
.btn svg { width: 22px; height: 22px; }
.ghost { display: inline-flex; align-items: center; gap: 8px; min-height: 56px; padding: 0 22px; border-radius: 16px; border: 1px solid var(--line); background: #1b1a18aa; color: var(--text); text-decoration: none; font-weight: 600; transition: border-color 0.2s, background 0.2s; }
.ghost:hover { border-color: #ffb23e88; background: var(--surface); }
.fine { font: 500 13px/1.4 var(--mono); color: var(--faint); letter-spacing: 0.02em; }
.link { color: var(--text); text-decoration: underline; text-decoration-color: #ffb23e99; text-underline-offset: 4px; font-weight: 600; }

/* Sections and reveal */
section { padding: clamp(64px, 10vw, 120px) 0; }
.reveal { opacity: 0; transform: translateY(24px); transition: opacity 0.9s var(--ease), transform 0.9s var(--ease); transition-delay: var(--d, 0s); }
.reveal.in { opacity: 1; transform: none; }
.card { background: linear-gradient(180deg, #1f1e1b, #181715); border: 1px solid var(--line); border-radius: 24px; padding: 28px; }

.foot { border-top: 1px solid var(--line); padding: 40px 0 56px; }
.foot .wrap { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px; align-items: center; }
.foot p { margin: 0; font-size: 14px; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  .mark path { stroke-dashoffset: 0; }
  .reveal { opacity: 1; transform: none; }
}
`;
