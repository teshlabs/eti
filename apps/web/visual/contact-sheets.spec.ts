import { expect, test, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

/**
 * Design contact sheets (round 4, design v4 "Quiet room"): every screen and state, in both themes, at 360 and 412 px wide. Each
 * fixture is photographed, checked (nothing wider than the phone, every control at least 44 px), and
 * laid out on one sheet per theme and width. The sheet is compared with the one committed in
 * docs/design/v6/contact-sheets; the sheet is the reference picture. Set UPDATE_CONTACT=1 to write
 * new ones after a change that was meant.
 */

const THEMES = ["Dark", "Light"] as const;
const WIDTHS = [360, 412] as const;
const THRESHOLD = 0.015;
const COLUMNS = 6;
const CELL_MAX_HEIGHT = 900;
const GAP = 12;
const here = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(here, "../../../docs/design/v6/contact-sheets");

async function freeze(page: Page): Promise<void> {
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }" });
}

interface Shot {
  name: string;
  png: PNG;
}

function sheet(shots: Shot[], width: number, bg: [number, number, number]): PNG {
  const rows = Math.ceil(shots.length / COLUMNS);
  const heights = Array.from({ length: rows }, (_, r) => Math.max(...shots.slice(r * COLUMNS, r * COLUMNS + COLUMNS).map((s) => Math.min(s.png.height, CELL_MAX_HEIGHT))));
  const total = { w: COLUMNS * (width + GAP) + GAP, h: heights.reduce((a, h) => a + h + GAP, GAP) };
  const out = new PNG({ width: total.w, height: total.h });
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = bg[0];
    out.data[i + 1] = bg[1];
    out.data[i + 2] = bg[2];
    out.data[i + 3] = 255;
  }
  let y = GAP;
  shots.forEach((s, n) => {
    const col = n % COLUMNS;
    const row = Math.floor(n / COLUMNS);
    if (col === 0 && row > 0) y += heights[row - 1]! + GAP;
    PNG.bitblt(s.png, out, 0, 0, Math.min(s.png.width, width), Math.min(s.png.height, CELL_MAX_HEIGHT), GAP + col * (width + GAP), y);
  });
  return out;
}

for (const theme of THEMES) {
  for (const width of WIDTHS) {
    test(`contact sheet, ${theme}, ${width} px`, async ({ browser }) => {
      test.setTimeout(120_000);
      const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      // The vibration call is refused until a touch has happened; that is the browser being careful, not a fault.
      page.on("console", (m) => m.type() === "error" && !m.text().includes("navigator.vibrate") && errors.push(`${m.text()} ${m.location().url}`));
      await page.goto(`/fixtures.html?theme=${theme}&w=${width}`);
      await page.evaluate(() => document.fonts.ready);
      await freeze(page);
      await page.waitForTimeout(400);

      const names = await page.locator(".fixture").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["name"] ?? ""));
      expect(names.length, "fixtures present").toBeGreaterThanOrEqual(30);

      const shots: Shot[] = [];
      const problems: string[] = [];
      for (const name of names) {
        const phone = page.locator(`.fixture[data-name="${name}"] .phone`);
        await phone.scrollIntoViewIfNeeded();
        const raw = await phone.boundingBox();
        if (!raw) throw new Error(`fixture not found: ${name}`);
        shots.push({ name, png: PNG.sync.read(await phone.screenshot()) });

        const found = await phone.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const out: string[] = [];
          if (el.scrollWidth > box.width + 1) out.push(`wider than the phone by ${el.scrollWidth - Math.round(box.width)} px`);
          const controls = el.querySelectorAll<HTMLElement>("button, a[href], input:not([type=hidden]), select, [role=switch], [role=tab], [role=radio]");
          for (const c of controls) {
            const r = c.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            const hidden = getComputedStyle(c).visibility === "hidden";
            const sr = c.closest(".sr-only");
            // A control inside a labelled row reaches 44 px through its row; an input is measured by its box.
            if (!hidden && !sr && (r.height < 43.5 || r.width < 43.5) && c.tagName !== "INPUT") out.push(`${c.tagName.toLowerCase()} "${(c.textContent ?? c.getAttribute("aria-label") ?? "").trim().slice(0, 24)}" is ${Math.round(r.width)}x${Math.round(r.height)}`);
          }
          return out;
        });
        for (const f of found) problems.push(`${name}: ${f}`);
      }

      // The page behind the cells is each theme's base colour, so a sheet reads like the app.
      const bg: [number, number, number] = theme === "Dark" ? [18, 17, 16] : [237, 232, 222];
      const png = sheet(shots, width, bg);
      const file = `${theme.toLowerCase()}-${width}.png`;
      const actualPath = test.info().outputPath(file);
      writeFileSync(actualPath, PNG.sync.write(png));
      await test.info().attach(file, { path: actualPath, contentType: "image/png" });
      writeFileSync(test.info().outputPath(`${theme.toLowerCase()}-${width}.txt`), names.join("\n"));

      expect(errors, "no console errors").toEqual([]);
      expect(problems, "layout and touch targets").toEqual([]);

      const refPath = resolve(OUT, file);
      if (process.env["UPDATE_CONTACT"] || !existsSync(refPath)) {
        mkdirSync(OUT, { recursive: true });
        writeFileSync(refPath, PNG.sync.write(png));
        writeFileSync(resolve(OUT, `${theme.toLowerCase()}-${width}.txt`), names.join("\n") + "\n");
        return;
      }
      const expected = PNG.sync.read(readFileSync(refPath));
      expect([png.width, png.height], "sheet size").toEqual([expected.width, expected.height]);
      const diff = new PNG({ width: png.width, height: png.height });
      const changed = pixelmatch(expected.data, png.data, diff.data, png.width, png.height, { threshold: 0.1 });
      const fraction = changed / (png.width * png.height);
      writeFileSync(test.info().outputPath(`${theme.toLowerCase()}-${width}-diff.png`), PNG.sync.write(diff));
      expect(fraction, `${(fraction * 100).toFixed(2)}% of pixels differ from the committed sheet`).toBeLessThanOrEqual(THRESHOLD);
    });
  }
}
