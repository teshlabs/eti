import { svelte } from "@sveltejs/vite-plugin-svelte";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };
// For the dev-only #/design-check route: never resolved at runtime outside `vite dev`, so it never
// reaches a built bundle, the Cloudflare preview, or the Android app (see DesignCheck.svelte).
const designRefAbs = fileURLToPath(new URL("../../docs/design/v2/reference", import.meta.url));

export default defineConfig({
  plugins: [svelte()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __DESIGN_REF_ABS__: JSON.stringify(designRefAbs) },
  build: { target: "es2022" },
  // Component tests mount Svelte in a DOM, which needs the browser build of Svelte rather than the server one.
  ...(process.env["VITEST"] ? { resolve: { conditions: ["browser"] } } : {}),
  test: { environment: "node", include: ["src/**/*.test.ts", "scripts/**/*.test.ts"] },
});
