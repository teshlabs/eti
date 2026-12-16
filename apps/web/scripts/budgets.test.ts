import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUDGETS, entryScripts, measure, overBudget } from "./budgets";

function fakeDist(script: string): string {
  const dir = mkdtempSync(join(tmpdir(), "eti-budget-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), '<script type="module" crossorigin src="/assets/index-abc.js"></script><link rel="modulepreload" href="/assets/vendor-def.js">');
  writeFileSync(join(dir, "assets", "index-abc.js"), script);
  writeFileSync(join(dir, "assets", "vendor-def.js"), "export {}");
  return dir;
}

describe("startup budget", () => {
  it("finds the scripts index.html loads, including preloads", () => {
    expect(entryScripts(fakeDist("x"))).toEqual(["assets/index-abc.js", "assets/vendor-def.js"]);
  });
  it("passes a small bundle", () => {
    expect(overBudget(measure(fakeDist("console.log(1)")))).toEqual([]);
  });
  it("fails a bundle over budget, using incompressible content", () => {
    let noise = "";
    for (let i = 0; i < 300_000; i++) noise += String.fromCharCode(33 + Math.floor(Math.random() * 90));
    const measured = measure(fakeDist(noise));
    expect(measured.firstPaintScriptGzipBytes).toBeGreaterThan(BUDGETS.firstPaintScriptGzipBytes);
    expect(overBudget(measured)).toHaveLength(1);
  });
});
