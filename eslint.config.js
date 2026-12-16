import js from "@eslint/js";
import tseslint from "typescript-eslint";

// Browser globals that must never appear in the pure core. This keeps dsp and engine
// runnable in tests, the replay tool and the Android app.
const browserGlobals = [
  "window",
  "document",
  "navigator",
  "localStorage",
  "indexedDB",
  "AudioContext",
  "AudioWorkletNode",
  "AudioWorkletProcessor",
  "MediaStream",
  "HTMLElement",
].map((name) => ({ name, message: "No browser APIs in packages/dsp, engine or knowledge." }));

export default tseslint.config(
  { ignores: ["**/dist/**", "**/dist-fixtures/**", "**/dist-e2e/**", "**/test-results/**", "**/node_modules/**", "**/.wrangler/**", "docs/**", "training/scripts/**", "apps/android/android/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["packages/dsp/**/*.ts", "packages/engine/**/*.ts", "packages/knowledge/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "no-restricted-globals": ["error", ...browserGlobals],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["svelte", "svelte/*", "@eti/web", "@eti/web/*"], message: "No UI code in the pure core." },
          ],
        },
      ],
    },
  },
  {
    // The service worker runs in a worker scope, not a page.
    files: ["apps/web/public/sw.js"],
    languageOptions: {
      globals: { self: "readonly", caches: "readonly", fetch: "readonly", URL: "readonly", Response: "readonly" },
    },
  },
);
