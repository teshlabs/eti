import { build } from "vite";
import { fileURLToPath } from "node:url";

// Branch previews also carry the fixtures page at /fixtures/fixtures.html, so every screen in every state can be
// opened and photographed at phone width from a preview link. Production (main) never gets it: the page shows
// made-up services and accounts, and it has no place in what volunteers install.
const branch = process.env["WORKERS_CI_BRANCH"];
if (branch && branch !== "main") {
  const root = fileURLToPath(new URL("..", import.meta.url));
  await build({
    root,
    configFile: fileURLToPath(new URL("../vite.fixtures.config.ts", import.meta.url)),
    base: "/fixtures/",
    logLevel: "warn",
    build: { outDir: "dist/fixtures", emptyOutDir: true },
  });
  console.log(`Fixtures page built into dist/fixtures for the ${branch} preview.`);
}
