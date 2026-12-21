import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vitest/config";

// The Worker imports its pages as text and its fonts and pictures as bytes, as wrangler bundles them.
const raw: Plugin = {
  name: "eti-site-raw",
  enforce: "pre",
  load(id) {
    if (/\.html$/.test(id)) return `export default ${JSON.stringify(readFileSync(id, "utf8"))};`;
    if (/\.(png|webp|woff2)$/.test(id)) return `export default new Uint8Array(${JSON.stringify([...readFileSync(id)])}).buffer;`;
    return null;
  },
};

export default defineConfig({ plugins: [raw] });
