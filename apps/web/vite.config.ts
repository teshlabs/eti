import { svelte } from "@sveltejs/vite-plugin-svelte";
import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

export default defineConfig({
  plugins: [svelte()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Chrome 111 and Safari 16 are the oldest WebViews the app runs in. Without this the CSS minifier assumes an older Safari and
  // keeps only -webkit-backdrop-filter, which Chrome ignores, so the glass would lose its blur.
  build: { target: "es2022", cssTarget: ["chrome111", "safari16"] },
  // Component tests mount Svelte in a DOM, which needs the browser build of Svelte rather than the server one.
  ...(process.env["VITEST"] ? { resolve: { conditions: ["browser"] } } : {}),
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
