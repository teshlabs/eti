import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

/**
 * Startup budget, checked on every build. A cold start to an interactive Home under 1.5 s on the
 * S21 FE is mostly the time to fetch, parse and run the first script, so the gzipped size of the
 * scripts the first screen needs is the part CI can hold. The numbers that need a phone (cold
 * start itself, tab switch time, 60 fps) are on the device checklist in docs/plan.md section 11.
 */
export const BUDGETS = {
  /** Gzipped bytes of every script index.html loads on first paint. Today about 144 KB. */
  firstPaintScriptGzipBytes: 200_000,
};

export function entryScripts(distDir: string): string[] {
  const html = readFileSync(`${distDir}/index.html`, "utf8");
  return [...html.matchAll(/<(?:script|link)[^>]*(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1] as string);
}

export function measure(distDir: string): { firstPaintScriptGzipBytes: number } {
  let total = 0;
  for (const rel of entryScripts(distDir)) total += gzipSync(readFileSync(`${distDir}/${rel}`)).length;
  return { firstPaintScriptGzipBytes: total };
}

export function overBudget(measured: { firstPaintScriptGzipBytes: number }): string[] {
  const out: string[] = [];
  if (measured.firstPaintScriptGzipBytes > BUDGETS.firstPaintScriptGzipBytes) {
    out.push(`First-paint scripts are ${measured.firstPaintScriptGzipBytes} bytes gzipped, over the ${BUDGETS.firstPaintScriptGzipBytes} budget.`);
  }
  return out;
}
