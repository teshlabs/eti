// Renders the design v3 proposal: one picture per screen per theme (390 x 844 CSS px is the v2 size;
// the S21 FE is closer to 412 x 915, which is what the proposal is drawn at), plus one contact sheet per
// screen showing all four themes side by side.
//   node docs/design/v3/render.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { SCREENS, ORDER } from "./screens.mjs";
import { css } from "./style.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const tokens = JSON.parse(readFileSync(resolve(root, "docs/design/v2/tokens.json"), "utf8"));
const THEMES = ["Bone", "Paper", "Linen", "Mono"];
const fonts = resolve(root, "apps/web/src/fonts");

const vars = (t) => Object.entries(tokens[t]).filter(([k]) => k !== "label").map(([k, v]) => `--${k}:${v}`).join(";");
const doc = (theme, body) => `<!doctype html><html><head><meta charset="utf-8"><style>${css(fonts)}</style></head><body style="${vars(theme)}">${body}</body></html>`;

const out = resolve(here, "proposal");
for (const t of THEMES) mkdirSync(resolve(out, t), { recursive: true });
mkdirSync(resolve(out, "sheets"), { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const tmp = resolve(here, ".tmp.html");

for (const [id] of ORDER) {
  for (const theme of THEMES) {
    writeFileSync(tmp, doc(theme, SCREENS[id]()));
    await page.goto("file://" + tmp);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: resolve(out, theme, `${id}.png`) });
  }
}

// Contact sheets: four themes in a row, scaled to half size.
const sheetCtx = await browser.newContext({ viewport: { width: 1680, height: 960 }, deviceScaleFactor: 1 });
const sheetPage = await sheetCtx.newPage();
for (const [id, label] of ORDER) {
  const cells = THEMES.map((t) => `<figure><img src="file://${resolve(out, t, id + ".png")}"><figcaption>${tokens[t].label}</figcaption></figure>`).join("");
  writeFileSync(tmp, `<!doctype html><body style="margin:0;background:#2b2b2b;font-family:Inter,system-ui,sans-serif;color:#ddd"><h1 style="font:600 20px Inter,sans-serif;padding:12px 24px;margin:0">${label}</h1><div style="display:flex;gap:16px;padding:0 24px">${cells.replaceAll("<figure>", '<figure style="margin:0">').replaceAll("<img", '<img style="width:396px;height:858px;border-radius:12px;display:block"')}</div><style>figcaption{padding:8px 0;font-size:14px}</style></body>`);
  await sheetPage.goto("file://" + tmp);
  await sheetPage.waitForLoadState("load");
  await sheetPage.screenshot({ path: resolve(out, "sheets", `${id}.png`) });
}
await browser.close();
console.log(`Rendered ${ORDER.length} screens in ${THEMES.length} themes.`);
