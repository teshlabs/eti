// Renders index.html to one PNG per direction and theme (four screens side by side), for review.
//   node docs/design/v6/directions/shoot.mjs   (needs Playwright's Chromium; CI runs it)
import { chromium } from "playwright";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ? resolve(process.argv[2]) : here;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1900, height: 1000 }, deviceScaleFactor: 1 });
await page.goto(`file://${resolve(here, "index.html")}`);
await page.evaluate(() => document.fonts.ready);
for (const row of await page.locator(".row").all()) {
  const name = await row.getAttribute("data-name");
  await row.screenshot({ path: resolve(out, `${name}.jpg`), type: "jpeg", quality: 88 });
}
await browser.close();
