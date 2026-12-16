import { expect, test, type Page } from "@playwright/test";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A whole Live session in the real built app, through a fix and its check, with a fake microphone that plays a file. */

const RATE = 48_000;

/** A 40 second file: a tone near 2.5 kHz that keeps getting louder (a mic and speaker feeding back), then a quiet room. */
function makeRingingFile(): string {
  const dir = join(tmpdir(), "eti-e2e");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, "ring-then-quiet.wav");
  if (existsSync(path)) return path;
  const seconds = 40;
  const n = RATE * seconds;
  const samples = new Int16Array(n);
  let seed = 7;
  const noise = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff - 0.5;
  };
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    // Room noise and a little band the whole time, so the quiet part is not digital silence.
    let v = noise() * 0.02;
    if (t < 20) {
      const grow = Math.min(1, t / 8);
      v += Math.sin(2 * Math.PI * 2500 * t) * (0.02 + 0.5 * grow * grow);
      v += Math.sin(2 * Math.PI * 220 * t) * 0.08 + noise() * 0.1;
    }
    samples[i] = Math.max(-1, Math.min(1, v)) * 32767;
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + samples.byteLength, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(samples.byteLength, 40);
  writeFileSync(path, Buffer.concat([header, Buffer.from(samples.buffer)]));
  return path;
}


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

const file = makeRingingFile();
test.use({
  permissions: ["microphone"],
  launchOptions: { executablePath: existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined, args: ["--headless", "--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${file}`] },
});

test("hears the ringing, asks for one change, and checks that it worked", async ({ page }) => {
  test.setTimeout(120_000);
  await guestHome(page);
  // A new setup is not set up yet: go through Setup, Mixer and Soundcheck, which is how a volunteer gets to Live.
  await page.getByRole("button", { name: "Set up your church" }).click();
  await page.getByRole("button", { name: "Next: your mixer" }).click();
  await page.getByRole("button", { name: "Next: soundcheck" }).click();
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page.getByText("Listening").first()).toBeVisible({ timeout: 20_000 });

  // The ring is picked up and the one thing to do is the biggest thing on the screen.
  const answer = page.locator(".answer");
  await expect(answer).toContainText(/Feedback|Do this now/i, { timeout: 40_000 });
  await expect(answer.getByRole("button", { name: "I did it" })).toBeVisible();

  await answer.getByRole("button", { name: "I did it" }).click();
  // The check watches what the room does next. The ring stops a few seconds later in the file, so the answer
  // leaves "Feedback" and says plainly how it went, whichever way the engine judged it.
  await expect(page.locator(".answer")).not.toContainText("Turn down the main voice now", { timeout: 60_000 });
  await expect(page.locator(".answer")).toContainText(/better|couldn't tell|fixed|still|all good|put it back|waiting for the music/i, { timeout: 30_000 });

  // End the service from the moment sheet, and land back on Home.
  await page.locator(".momentchip").click();
  await page.getByRole("dialog").getByRole("button", { name: "End service" }).click();
  await expect(page.getByRole("button", { name: /Venue:/ })).toBeVisible({ timeout: 20_000 });
});
