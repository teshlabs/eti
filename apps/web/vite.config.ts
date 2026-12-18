import { svelte } from "@sveltejs/vite-plugin-svelte";
import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";
import { bundleVersion } from "./scripts/build-version";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

export default defineConfig({
  plugins: [svelte()],
  // __BUNDLE_VERSION__ is the self-update version of the web code baked into an APK. The plugin
  // reports that built-in code as the APK's own version name, which says nothing about how new the
  // web code is, so the update check compares against this instead.
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __BUNDLE_VERSION__: JSON.stringify(bundleVersion()) },
  build: { target: "es2022" },
  // Component tests mount Svelte in a DOM, which needs the browser build of Svelte rather than the server one.
  ...(process.env["VITEST"] ? { resolve: { conditions: ["browser"] } } : {}),
  test: { environment: "node", include: ["src/**/*.test.ts", "scripts/**/*.test.ts"] },
});
