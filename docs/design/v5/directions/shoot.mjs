// Renders docs/design/v5/directions/index.html to one PNG per direction and theme, at 2x for review.
//   node docs/design/v5/directions/shoot.mjs
import { chromium } from "playwright";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1300, height: 900 }, deviceScaleFactor: 2 });
await page.goto(`file://${resolve(here, "index.html")}`);
await page.evaluate(() => document.fonts.ready);
for (const row of await page.locator(".row").all()) {
  const name = await row.getAttribute("data-name");
  await row.screenshot({ path: resolve(here, `${name}.png`) });
}
await page.locator("#board").screenshot({ path: resolve(here, "all.png"), scale: "css" });
await browser.close();
