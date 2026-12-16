import { expect, test, type Page } from "@playwright/test";

/**
 * The product flows after sign-in, against the real built app: setups, venues, appearance, reload in the
 * middle of a flow, a phone that will not let Etí save.
 */

test.beforeEach(async ({ page }) => {
  await page.route("https://accounts.google.com/gsi/client", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
});

async function guestHome(page: Page, venue = "Grace Chapel"): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Continue without an account" }).click();
  await page.getByLabel("Venue name").fill(venue);
  await page.getByRole("button", { name: "Set up the first setup" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("button", { name: new RegExp(`Venue: ${venue}`) })).toBeVisible();
}

test.describe("setups", () => {
  test("add, rename, copy, switch and delete a setup", async ({ page }) => {
    await guestHome(page);
    const setups = page.getByRole("list", { name: "Setups" });

    await page.getByRole("button", { name: "Add a setup" }).click();
    await page.getByLabel("Name of the new setup").fill("Youth night");
    await page.getByRole("button", { name: "Add setup" }).click();
    // A new setup opens straight into its own Setup screen.
    await expect(page.getByRole("heading", { name: "What is on your stage?" })).toBeVisible();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(setups.getByText("Youth night")).toBeVisible();

    await page.getByRole("button", { name: "Rename", exact: true }).click();
    await page.getByLabel("New name").fill("Friday youth");
    await page.getByRole("button", { name: "Save name" }).click();
    await expect(setups.getByText("Friday youth")).toBeVisible();

    await page.getByRole("button", { name: "Copy this setup" }).click();
    await expect(setups.getByText(/Friday youth copy/)).toBeVisible();

    // Switching: the other setup becomes the one in use.
    await setups.getByRole("button", { name: /Sunday service|My church/ }).first().click();
    await expect(setups.locator('[aria-current="true"]')).toContainText(/Sunday service|My church/);

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.getByRole("alertdialog").getByRole("button", { name: /^Delete / }).click();
    await expect(setups.getByRole("button")).toHaveCount(2);
  });

  test("a reload in the middle of Setup keeps what was typed", async ({ page }) => {
    await guestHome(page);
    await page.getByRole("button", { name: "Change this setup" }).click();
    const name = page.getByLabel("Name of this setup");
    await name.fill("Evening service");
    await name.blur();
    // A change in the middle of the flow is kept without a Save button: change a count too, then leave.
    await page.getByRole("button", { name: /^Kick/ }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: /Venue:/ })).toBeVisible();
    // It was saved: this is a different page load, reading from the phone's database.
    await expect(page.getByRole("list", { name: "Setups" }).getByText("Evening service")).toBeVisible();
  });
});

test.describe("appearance", () => {
  test("Dark is the default; Light and Match the phone are chosen in Profile and survive a reload", async ({ page }) => {
    await guestHome(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "Dark");
    await page.getByRole("button", { name: /Venue:/ }).click();
    const group = page.getByRole("radiogroup", { name: /Appearance|Theme/ });
    await group.getByRole("radio", { name: "Light" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "Light");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "Light");

    await page.getByRole("button", { name: /Venue:/ }).click();
    await page.getByRole("radiogroup", { name: /Appearance|Theme/ }).getByRole("radio", { name: "Match the phone" }).click();
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "Dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "Light");
  });

  test("a phone that had an old theme moves to the nearest new one before first paint", async ({ browser }) => {
    for (const [old, now] of [["Bone", "Dark"], ["Mono", "Dark"], ["Paper", "Light"], ["Linen", "Light"]] as const) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.addInitScript((choice) => localStorage.setItem("eti.theme", choice), old);
      await page.route("https://accounts.google.com/gsi/client", (r) => r.fulfill({ contentType: "text/javascript", body: "" }));
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", now);
      await context.close();
    }
  });
});

test.describe("when the phone will not save", () => {
  test("says so plainly and does not lose the screen", async ({ page }) => {
    await page.addInitScript(() => {
      // A phone with storage turned off or full: opening the database is refused.
      Object.defineProperty(window, "indexedDB", { value: { open: () => { throw new DOMException("blocked", "SecurityError"); } }, configurable: true });
    });
    await page.goto("/");
    await expect(page.getByText(/would not let Etí save/i)).toBeVisible();
  });
});
