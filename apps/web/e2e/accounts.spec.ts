import { expect, test, type Page } from "@playwright/test";

const CLIENT = "test-client.apps.googleusercontent.com";

/** Every test fails on a console error or warning, so a broken screen cannot hide. */
test.beforeEach(async ({ page }) => {
  // No internet in CI: answer Google's script with an empty one, as a blocked network would look to the page, without a console error.
  await page.route("https://accounts.google.com/gsi/client", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
  const bad: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") bad.push(m.text());
  });
  page.on("pageerror", (e) => bad.push(String(e)));
  (page as Page & { bad: string[] }).bad = bad;
});
test.afterEach(async ({ page }) => {
  // The service worker and icon fetches can log on a bare preview server; anything else is a bug.
  const bad = (page as Page & { bad: string[] }).bad.filter((t) => !/service.?worker|favicon|manifest|Failed to load resource/i.test(t));
  expect(bad).toEqual([]);
});

/** The first venue goes straight into Setup; these tests want Home, so step back out of it. */
async function finishVenue(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Set up the first setup" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
}

const welcome = (page: Page) => page.getByRole("button", { name: "Continue without an account" });

async function mockGoogle(page: Page, payload: Record<string, unknown>): Promise<void> {
  await page.addInitScript(
    ({ payload }) => {
      const enc = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      const token = `${enc({ alg: "RS256" })}.${enc(payload)}.sig`;
      (window as unknown as { google: unknown }).google = {
        accounts: {
          id: {
            initialize: (c: { callback: (r: { credential: string }) => void }) => ((window as unknown as { __cb: unknown }).__cb = () => c.callback({ credential: token })),
            renderButton: (el: HTMLElement) => {
              const b = document.createElement("button");
              b.textContent = "Continue with Google";
              b.style.minHeight = "44px";
              b.onclick = () => (window as unknown as { __cb: () => void }).__cb();
              el.append(b);
            },
          },
        },
      };
    },
    { payload },
  );
}

test("first open shows the welcome, and guest goes on to name a first venue then Setup", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Etí" })).toBeVisible();
  await welcome(page).click();
  await page.getByLabel("Venue name").fill("Grace Chapel");
  await page.getByRole("radio", { name: "Church" }).click();
  await page.getByRole("button", { name: "Set up the first setup" }).click();
  await expect(page.getByRole("heading", { name: "What is on your stage?" })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("button", { name: /Venue: Grace Chapel/ })).toBeVisible();
});

test("a returning guest lands on Home with no welcome, even after a reload", async ({ page }) => {
  await page.goto("/");
  await welcome(page).click();
  await page.getByLabel("Venue name").fill("Grace Chapel");
  await finishVenue(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Etí" })).toHaveCount(0);
  await expect(welcome(page)).toHaveCount(0);
});

test("create an account with email, with inline validation and a strength hint", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Email").fill("nope");
  await page.getByLabel("Email").blur();
  await expect(page.getByText("That email address does not look right.")).toBeVisible();
  await page.getByLabel("Password").fill("abc");
  await expect(page.getByTestId("strength")).toHaveText(/at least 8/);
  await page.getByLabel("Password").fill("Sunday-Morning-2026!");
  await expect(page.getByTestId("strength")).toHaveText("Strong");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByLabel("Password")).toHaveAttribute("type", "text");
  await page.getByLabel("Your name").fill("Ada Obi");
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByLabel("Venue name")).toBeVisible();
});

test("sign in: wrong password is refused plainly, the right one gets in, sign out returns to the gate", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Your name").fill("Ada Obi");
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByLabel("Password").fill("Sunday-2026");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Venue name").fill("Grace Chapel");
  await finishVenue(page);
  await page.getByRole("button", { name: /Venue: Grace Chapel/ }).click();
  await expect(page.getByText("ada@example.com · signed in with Email")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Sign in with email" }).click();
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("That email and password do not match.")).toBeVisible();
  await page.getByLabel("Password").fill("Sunday-2026");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: /Venue: Grace Chapel/ })).toBeVisible();
});

test("forgot password says honestly what is possible now", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in with email" }).click();
  await page.getByRole("button", { name: "Forgot your password?" }).click();
  await expect(page.getByText(/Resetting by email arrives/)).toBeVisible();
});

test("Google path with a mocked response creates an account", async ({ page }) => {
  await mockGoogle(page, { aud: CLIENT, iss: "https://accounts.google.com", exp: Math.floor(Date.now() / 1000) + 3600, sub: "g1", email: "tunde@example.com", name: "Tunde A" });
  await page.goto("/");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.getByLabel("Venue name")).toBeVisible();
});

test("a Google response made for another app is refused", async ({ page }) => {
  await mockGoogle(page, { aud: "someone-else", iss: "https://accounts.google.com", exp: Math.floor(Date.now() / 1000) + 3600, sub: "g1", email: "x@example.com" });
  await page.goto("/");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.getByText(/made for a different app/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Etí" })).toBeVisible();
});

test("venues: add, rename, copy, delete with a confirmation that says what is lost", async ({ page }) => {
  await page.goto("/");
  await welcome(page).click();
  await page.getByLabel("Venue name").fill("Grace Chapel");
  await finishVenue(page);
  await page.getByRole("button", { name: /Venue: Grace Chapel/ }).click();
  await page.getByRole("button", { name: "Add a venue" }).click();
  await page.getByLabel("Name of the new venue").fill("Youth Hall");
  await page.getByRole("radio", { name: "Event hall" }).click();
  await page.getByRole("button", { name: "Add venue" }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: /Venue: Youth Hall/ }).click();
  await expect(page.getByText("Grace Chapel")).toBeVisible();
  await page.getByRole("button", { name: "Copy" }).first().click();
  await expect(page.getByText("Grace Chapel copy")).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).first().click();
  await expect(page.getByText(/every setup in it and their past services will be gone/)).toBeVisible();
  await page.getByRole("button", { name: "Keep it" }).click();
});

test("delete account removes it, and sign in with it fails afterwards", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Your name").fill("Ada Obi");
  await page.getByLabel("Email").fill("gone@example.com");
  await page.getByLabel("Password").fill("Sunday-2026");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Venue name").fill("Temp");
  await finishVenue(page);
  await page.getByRole("button", { name: /Venue: Temp/ }).click();
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByLabel("Type DELETE to confirm").fill("delete");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.getByRole("button", { name: "Sign in with email" }).click();
  await page.getByLabel("Email").fill("gone@example.com");
  await page.getByLabel("Password").fill("Sunday-2026");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("That email and password do not match.")).toBeVisible();
});

test("guest to account keeps the venue", async ({ page }) => {
  await page.goto("/");
  await welcome(page).click();
  await page.getByLabel("Venue name").fill("Grace Chapel");
  await finishVenue(page);
  await page.getByRole("button", { name: /Venue: Grace Chapel/ }).click();
  await page.getByRole("button", { name: "Sign in or create an account" }).click();
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Your name").fill("Ada");
  await page.getByLabel("Email").fill("ada2@example.com");
  await page.getByLabel("Password").fill("Sunday-2026");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: /Bring your setups/ })).toBeVisible();
  await page.getByRole("button", { name: "Bring them in" }).click();
  await expect(page.getByRole("button", { name: /Venue: Grace Chapel/ })).toBeVisible();
});

test("old setups saved before accounts come in, nothing lost", async ({ page }) => {
  await page.goto("/");
  await welcome(page).click();
  await page.getByLabel("Venue name").fill("Seed");
  await finishVenue(page);
  // Write an old-style row straight into the legacy store, as an earlier version of the app left it.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("eti");
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("setups", "readwrite");
          tx.objectStore("setups").put({ id: "old-1", name: "Old church", venue: "church", mainWord: "House", createdAt: 1, updatedAt: 1, configured: true });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await page.reload();
  await page.getByRole("button", { name: /Venue:/ }).click();
  await expect(page.getByText("Old church")).toBeVisible();
});

test("offline: the guest path works with no network, once the app has been opened", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  // One more visit, now controlled by the service worker, so everything the app needs is in its cache.
  await page.reload();
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await page.reload();
  await welcome(page).click();
  await page.getByLabel("Venue name").fill("Offline Chapel");
  await finishVenue(page);
  await expect(page.getByRole("button", { name: /Venue: Offline Chapel/ })).toBeVisible();
});

test("every control on the gate is at least 44 px tall", async ({ page }) => {
  await page.goto("/");
  for (const b of await page.getByRole("button").all()) {
    const box = await b.boundingBox();
    if (box && box.height > 0) expect(box.height, await b.innerText()).toBeGreaterThanOrEqual(44);
  }
});
