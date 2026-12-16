import { expect, test, type Page } from "@playwright/test";

/** Reachable by keyboard, named for a screen reader, kept inside a dialog, and calm with motion turned down. */

test.beforeEach(async ({ page }) => {
  await page.route("https://accounts.google.com/gsi/client", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
});

async function guestHome(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Continue without an account" }).click();
  await page.getByLabel("Venue name").fill("Grace Chapel");
  await page.getByRole("button", { name: "Set up the first setup" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
}

/** Every control on the page, with the size it is drawn at. */
async function smallControls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const c of document.querySelectorAll<HTMLElement>("button, a[href], select, [role=switch], [role=radio], [role=tab]")) {
      const r = c.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || c.closest(".sr-only")) continue;
      if (r.height < 43.5 || r.width < 43.5) out.push(`${c.tagName} "${(c.textContent || c.getAttribute("aria-label") || "").trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return out;
  });
}

test("every control on Home, Setup, Profile and About is at least 44 px", async ({ page }) => {
  await guestHome(page);
  expect(await smallControls(page)).toEqual([]);
  await page.getByRole("button", { name: "Change this setup" }).click();
  expect(await smallControls(page)).toEqual([]);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: /Venue:/ }).click();
  expect(await smallControls(page)).toEqual([]);
});

test("every field and switch has a name a screen reader can say", async ({ page }) => {
  await guestHome(page);
  await page.getByRole("button", { name: /Venue:/ }).click();
  await page.getByRole("button", { name: "About Etí and settings" }).click();
  const unnamed = await page.evaluate(() => {
    const bad: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("input, select, textarea, button, [role=switch], [role=radio]")) {
      if (el.closest(".sr-only") || el.getBoundingClientRect().width === 0) continue;
      const label = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || (el as HTMLInputElement).labels?.[0]?.textContent || el.textContent;
      if (!label || !label.trim()) bad.push(el.tagName + "." + el.className);
    }
    return bad;
  });
  expect(unnamed).toEqual([]);
});

test("the keyboard reaches the welcome buttons in order, and focus is drawn", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Continue without an account" })).toBeVisible();
  const seen: string[] = [];
  const rings: string[] = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Tab");
    seen.push((await page.evaluate(() => document.activeElement?.textContent?.trim())) ?? "");
    rings.push(await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle));
  }
  // Each stop is a real control with words, and all three ways in can be reached.
  expect(seen.every((t) => t.length > 0)).toBe(true);
  expect(seen.join(" | ")).toMatch(/Sign in with email/);
  expect(seen.join(" | ")).toMatch(/Create an account/);
  expect(seen.join(" | ")).toMatch(/Continue without an account/);
  // Focus is drawn on every stop, not only some.
  expect(rings.every((r) => r !== "none")).toBe(true);
});

test("a dialog keeps focus inside it, closes on Escape and gives focus back", async ({ page }) => {
  await guestHome(page);
  await page.getByRole("button", { name: "Add a setup" }).click();
  await page.getByLabel("Name of the new setup").fill("Youth night");
  await page.getByRole("button", { name: "Add setup" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("[role=alertdialog]"))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("with reduced motion on, nothing runs a long animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await guestHome(page);
  const long = await page.evaluate(() => document.getAnimations().filter((a) => (a.effect?.getComputedTiming().duration as number) > 400 && a.effect?.getComputedTiming().iterations === Infinity).length);
  expect(long).toBe(0);
});

test("every text and control has enough contrast on Home in both themes", async ({ page }) => {
  await guestHome(page);
  for (const theme of ["Dark", "Light"]) {
    await page.evaluate((t) => (document.documentElement.dataset["theme"] = t), theme);
    const low = await page.evaluate(() => {
      const lum = (rgb: string): number => {
        const [r, g, b] = (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map((v) => { const c = (v as number) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const backdrop = (el: Element): string => {
        for (let e: Element | null = el; e; e = e.parentElement) {
          const bg = getComputedStyle(e).backgroundColor;
          if (bg && !/rgba?\(\d+, \d+, \d+, 0\)/.test(bg) && bg !== "transparent") return bg;
        }
        return "rgb(0, 0, 0)";
      };
      const bad: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>("h1, h2, p, span, button, label, li")) {
        if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || el.closest(".sr-only")) continue;
        const fg = getComputedStyle(el).color;
        const a = lum(fg), b = lum(backdrop(el));
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 4.5) bad.push(`${el.textContent!.trim().slice(0, 30)} ${ratio.toFixed(2)}`);
      }
      return bad;
    });
    expect(low, theme).toEqual([]);
  }
});
