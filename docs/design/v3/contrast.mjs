// Checks the proposal's text pairings against 4.5:1 in every theme, using the v2 tokens.
//   node docs/design/v3/contrast.mjs
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const tokens = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../v2/tokens.json"), "utf8"));
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (hex) => { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// The pairs the proposal uses for text: body on page, secondary on page, button label on accent, accent text on page (status words).
const pairs = [["text", "base"], ["dim", "base"], ["accText", "acc"], ["acc", "base"]];
let failed = 0;
for (const [theme, t] of Object.entries(tokens)) {
  for (const [fg, bg] of pairs) {
    const r = ratio(t[fg].slice(0, 7), t[bg].slice(0, 7));
    const ok = r >= 4.5;
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${theme.padEnd(6)} ${fg} on ${bg}: ${r.toFixed(2)}`);
  }
}
process.exit(failed ? 1 : 0);
