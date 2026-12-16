import { expect, test, type Page } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

/**
 * Design v2 section 11: each pictured screen, in each theme, at 390x844 @2x, animations paused at
 * their start, compared with its reference picture by pixelmatch. The aura layer and the orb rings
 * are mid-animation in the pictures, so they are masked out (painted the same flat colour in both
 * images) rather than compared. Pass is no more than 1.5 percent of pixels differing.
 *
 * LiveNumbers has no case here: the shipped app keeps "Show numbers" as an additive panel on the
 * resting Live screen (see PR 4's notes), not the picture's full-screen takeover, so there is no
 * real screen to hold against that picture.
 */

const THEMES = ["Bone", "Paper", "Linen", "Mono"] as const;
const SCREENS = ["Main", "LiveFix", "LiveFeedback", "Home", "Setup"] as const;
const THRESHOLD = 0.015;
const here = dirname(fileURLToPath(import.meta.url));
const REFERENCE_ROOT = resolve(here, "../../../docs/design/v2/reference");

async function freezeAnimations(page: Page): Promise<void> {
  await page.addStyleTag({ content: "*, *::before, *::after { animation: none !important; transition: none !important; }" });
}

type MaskBox = { x: number; y: number; width: number; height: number };

async function screenshotWithMasks(page: Page, name: string): Promise<{ png: PNG; masks: MaskBox[] }> {
  const locator = page.locator(`.fixture.kit[data-name="${name}"]`);
  await locator.scrollIntoViewIfNeeded();
  const raw = await locator.boundingBox();
  if (!raw) throw new Error(`fixture not found: ${name}`);
  // Round the crop origin to a whole device pixel first, so the clip always lands on exactly
  // 390x844 CSS px (780x1688 at the configured 2x scale) instead of losing a row to rounding.
  const box = { x: Math.round(raw.x), y: Math.round(raw.y) };

  const buffer = await page.screenshot({ clip: { x: box.x, y: box.y, width: 390, height: 844 } });
  const png = PNG.sync.read(buffer);
  const scale = png.width / 390;

  const masks: MaskBox[] = [];
  // ".a"/".b" are Aura's own two blob boxes (the glow itself, not its full-bleed inset:0 wrapper,
  // which would otherwise mask the whole screen and the real content drawn over it).
  for (const selector of [".a", ".b", ".ring"]) {
    const els = page.locator(`.fixture.kit[data-name="${name}"] ${selector}`);
    const count = await els.count();
    for (let i = 0; i < count; i++) {
      const b = await els.nth(i).boundingBox();
      if (!b) continue;
      masks.push({ x: (b.x - box.x) * scale, y: (b.y - box.y) * scale, width: b.width * scale, height: b.height * scale });
    }
  }
  paintMasks(png, masks);
  return { png, masks };
}

function paintMasks(png: PNG, boxes: { x: number; y: number; width: number; height: number }[]): void {
  for (const b of boxes) {
    const x0 = Math.max(0, Math.floor(b.x));
    const y0 = Math.max(0, Math.floor(b.y));
    const x1 = Math.min(png.width, Math.ceil(b.x + b.width));
    const y1 = Math.min(png.height, Math.ceil(b.y + b.height));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (png.width * y + x) << 2;
        png.data[idx] = 0;
        png.data[idx + 1] = 0;
        png.data[idx + 2] = 0;
        png.data[idx + 3] = 255;
      }
    }
  }
}

for (const theme of THEMES) {
  for (const screen of SCREENS) {
    test(`${screen} matches its reference picture in ${theme}`, async ({ page }) => {
      await page.goto("/fixtures.html");
      await freezeAnimations(page);

      const name = `kit-${theme}-${screen}`;
      const { png: actual, masks } = await screenshotWithMasks(page, name);

      const refPath = resolve(REFERENCE_ROOT, theme, `${screen}.png`);
      const expected = PNG.sync.read(readFileSync(refPath));
      expect(actual.width, "screenshot width must match the reference picture").toBe(expected.width);
      expect(actual.height, "screenshot height must match the reference picture").toBe(expected.height);
      // The reference picture is mid-animation in the aura and orb rings; mask the same boxes there
      // so those regions, painted the same flat colour in both images, never count as a difference.
      paintMasks(expected, masks);

      const diff = new PNG({ width: actual.width, height: actual.height });
      const diffPixels = pixelmatch(expected.data, actual.data, diff.data, actual.width, actual.height, { threshold: 0.1 });
      const fraction = diffPixels / (actual.width * actual.height);

      // Written to disk (not just an in-memory body) so a failure's screenshots survive as real
      // files under test-results, where the CI job's artifact upload step can find them.
      const actualPath = test.info().outputPath(`${name}-actual.png`);
      const diffPath = test.info().outputPath(`${name}-diff.png`);
      writeFileSync(actualPath, PNG.sync.write(actual));
      writeFileSync(diffPath, PNG.sync.write(diff));
      await test.info().attach(`${name}-actual.png`, { path: actualPath, contentType: "image/png" });
      await test.info().attach(`${name}-diff.png`, { path: diffPath, contentType: "image/png" });

      expect(fraction, `${name}: ${(fraction * 100).toFixed(2)}% of pixels differ`).toBeLessThanOrEqual(THRESHOLD);
    });
  }
}
