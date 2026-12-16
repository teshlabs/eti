import { defineConfig, type LaunchOptions } from "@playwright/test";
import { existsSync } from "node:fs";

// The pre-installed system Chromium, when present, so a local run never needs its own download.
// It is already the full build (not the headless shell, see below), so no channel is needed
// alongside it: Playwright rejects passing both a channel and an executablePath at once.
const systemChromium = "/opt/pw-browsers/chromium";
const hasSystemChromium = existsSync(systemChromium);
// Without a channel, Playwright runs headless Chromium as its separate, lighter "headless shell"
// build, whose text rendering is visibly coarser than full Chromium's. This pixel-diff suite needs
// the same rendering a person would actually see, in CI and locally alike.
const launchOptions: LaunchOptions = hasSystemChromium
  ? { executablePath: systemChromium, args: ["--headless", "--no-sandbox"] }
  : { channel: "chromium" };

export default defineConfig({
  testDir: "./visual",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4319",
    viewport: { width: 360, height: 800 },
    deviceScaleFactor: 1,
    launchOptions,
  },
  webServer: {
    command: "npm run build:fixtures && npm run preview -- --outDir dist-fixtures --port 4319 --strictPort",
    url: "http://localhost:4319/fixtures.html",
    reuseExistingServer: !process.env["CI"],
    timeout: 60_000,
  },
});
