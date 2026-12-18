import { test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Review pictures: one PNG per fixture, theme and width, for reading screen by screen during the design
 * review loop (the contact sheets are the reference; these are for looking closely). Runs only when
 * REVIEW_OUT names a folder, so the ordinary visual check is unchanged.
 */

const OUT = process.env["REVIEW_OUT"];
const THEMES = ["Dark", "Light"] as const;
const WIDTHS = [360, 412] as const;

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test(`review pictures, ${theme}, ${width} px`, async ({ browser }) => {
      test.skip(!OUT, "set REVIEW_OUT to write review pictures");
      test.setTimeout(180_000);
      const dir = resolve(OUT!, `${theme.toLowerCase()}-${width}`);
      mkdirSync(dir, { recursive: true });
      const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      await page.goto(`/fixtures.html?theme=${theme}&w=${width}`);
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }" });
      await page.waitForTimeout(400);
      const names = await page.locator(".fixture").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["name"] ?? ""));
      for (const name of names) {
        const phone = page.locator(`.fixture[data-name="${name}"] .phone`);
        await phone.scrollIntoViewIfNeeded();
        await phone.screenshot({ path: resolve(dir, `${name}.jpg`), type: "jpeg", quality: 85 });
      }
    });
  }
}
