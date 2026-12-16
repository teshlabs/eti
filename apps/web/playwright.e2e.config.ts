import { defineConfig, type LaunchOptions } from "@playwright/test";
import { existsSync } from "node:fs";

const systemChromium = "/opt/pw-browsers/chromium";
const launchOptions: LaunchOptions = existsSync(systemChromium) ? { executablePath: systemChromium, args: ["--headless", "--no-sandbox"] } : { channel: "chromium" };

/** End-to-end flows against the real built app, with a test Google client id baked in so the Google path can be driven by a mocked response. */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4320", viewport: { width: 390, height: 844 }, launchOptions },
  webServer: {
    command: "VITE_GOOGLE_CLIENT_ID=test-client.apps.googleusercontent.com vite build --outDir dist-e2e && vite preview --outDir dist-e2e --port 4320 --strictPort",
    url: "http://localhost:4320/",
    reuseExistingServer: !process.env["CI"],
    timeout: 90_000,
  },
});
