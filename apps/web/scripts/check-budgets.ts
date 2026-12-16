import { fileURLToPath } from "node:url";
import { measure, overBudget } from "./budgets";

const dist = fileURLToPath(new URL("../dist", import.meta.url));
const measured = measure(dist);
const problems = overBudget(measured);
console.log(`First-paint scripts: ${measured.firstPaintScriptGzipBytes} bytes gzipped.`);
if (problems.length > 0) {
  for (const p of problems) console.error(p);
  process.exit(1);
}
