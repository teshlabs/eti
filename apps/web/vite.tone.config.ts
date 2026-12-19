import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

// The room tone page (/tone), opened on the laptop or second phone at the mixer. It is built on its
// own into the same dist after the app, so it shares no chunk with the app: as one build the two
// pages split their common code into a shared chunk, which cost the app's first screen about 4 KB
// gzipped for nothing. Its own copy of that code loads only on the tone page.
export default defineConfig({
  plugins: [svelte()],
  define: { __APP_VERSION__: JSON.stringify("tone"), __BUNDLE_VERSION__: JSON.stringify("tone") },
  publicDir: false,
  build: { target: "es2022", outDir: "dist", emptyOutDir: false, rollupOptions: { input: ["tone.html"] } },
});
