import { svelte } from "@sveltejs/vite-plugin-svelte";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

// The fixtures page, and the page that lays the design directions side by side, are for looking at screens in known states and for screenshots. It is built on its own, into a
// folder the app's build never touches, and is never deployed.
export default defineConfig({
  plugins: [svelte()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __BUNDLE_VERSION__: JSON.stringify("fixture") },
  publicDir: false,
  build: { target: "es2022", outDir: "dist-fixtures", emptyOutDir: true, rollupOptions: { input: ["fixtures.html", "directions.html"] } },
});
