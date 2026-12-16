import { defineConfig, type LaunchOptions } from "@playwright/test";
import { existsSync } from "node:fs";

// The pre-installed system Chromium, when present, so a local run never needs its own download.
// CI has no such path, so it falls back to whatever `playwright install` put on PATH there.
const systemChromium = "/opt/pw-browsers/chromium";
const launchOptions: LaunchOptions = existsSync(systemChromium) ? { executablePath: systemChromium, args: ["--headless", "--no-sandbox"] } : {};

export default defineConfig({
  testDir: "./visual",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4319",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    launchOptions,
  },
  webServer: {
    command: "npm run build:fixtures && npm run preview -- --outDir dist-fixtures --port 4319 --strictPort",
    url: "http://localhost:4319/fixtures.html",
    reuseExistingServer: !process.env["CI"],
    timeout: 60_000,
  },
});
