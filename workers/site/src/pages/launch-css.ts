// The style sheet the three pages share, inlined into each so a page is one request on a slow connection.
// Colours are Etí's Light theme (apps/web/src/theme/theme.css): cream paper, near-black ink, and amber only
// where the app itself uses it, on the one card that says "do this now".
export const launchCss = String.raw`
@font-face { font-family: "Bricolage Grotesque"; font-weight: 200 800; font-display: swap; src: url("/l/bricolage.woff2") format("woff2"); }
@font-face { font-family: "Geist Mono"; font-weight: 100 900; font-display: swap; src: url("/l/geist-mono.woff2") format("woff2"); }
:root {
  color-scheme: light;
  --base: #f3efe7; --surface: #fffdf9; --raised: #e9e3d7; --line: #dcd4c5;
  --text: #16140f; --dim: #5b564c; --faint: #655f53;
  --accent: #8a4f00; --act: #ffb23e; --onAct: #1b1305; --good: #136637; --danger: #a8281a; --alarm: #b3261e;
  --ease: cubic-bezier(0.22, 1, 0.36, 1);
  --mono: "Geist Mono", ui-monospace, monospace;
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; min-height: 100dvh; background: var(--base); color: var(--text); font: 17px/1.5 "Bricolage Grotesque", system-ui, sans-serif; -webkit-font-smoothing: antialiased; overflow-x: hidden; }
a { color: inherit; }
img, svg { display: block; }
.wrap { width: min(100% - 40px, 1160px); margin-inline: auto; }
.mono { font-family: var(--mono); }
.label { font: 500 12px/1.3 var(--mono); letter-spacing: 0.14em; text-transform: uppercase; color: var(--faint); }

.bar { position: sticky; top: 0; z-index: 20; background: #f3efe7e6; backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border-bottom: 1px solid transparent; transition: border-color 0.3s; }
.bar.scrolled { border-bottom-color: var(--line); }
.bar .wrap { display: flex; align-items: center; justify-content: space-between; height: 64px; gap: 16px; }
.brand { display: flex; align-items: center; gap: 10px; text-decoration: none; font-weight: 700; font-size: 20px; letter-spacing: -0.01em; }
.brand .by { font: 500 12px/1 var(--mono); letter-spacing: 0.14em; text-transform: uppercase; color: var(--faint); }
.mark { flex: none; }
.mark rect { fill: var(--text); }
.mark path { fill: none; stroke: var(--base); stroke-width: 30; stroke-linecap: round; }
.toplink { font-weight: 600; font-size: 15px; text-decoration: none; min-height: 44px; display: inline-flex; align-items: center; padding: 0 4px; border-bottom: 2px solid transparent; }
.toplink:hover { border-bottom-color: var(--act); }

.btn { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 56px; padding: 0 26px; border-radius: 14px; border: 0; cursor: pointer; text-decoration: none; font: 600 17px/1 "Bricolage Grotesque", system-ui, sans-serif; background: var(--text); color: var(--surface); transition: transform 0.2s var(--ease), box-shadow 0.2s var(--ease); -webkit-tap-highlight-color: transparent; }
.btn:hover { transform: translateY(-1px); box-shadow: 0 10px 24px -12px #16140f99; }
.btn:active { transform: scale(0.98); }
.btn.light { background: var(--surface); color: var(--text); box-shadow: inset 0 0 0 1px var(--line); }
.btn svg { width: 20px; height: 20px; }
.btn:focus-visible, .toplink:focus-visible, a:focus-visible, button:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }

.reveal { opacity: 0; transform: translateY(28px); transition: opacity 1s var(--ease), transform 1s var(--ease); transition-delay: var(--d, 0s); }
.reveal.in { opacity: 1; transform: none; }

.foot { border-top: 1px solid var(--line); padding: 32px 0 48px; }
.foot .wrap { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px; align-items: center; }
.foot p { margin: 0; color: var(--dim); font-size: 15px; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
  .reveal { opacity: 1; transform: none; }
}
`;
