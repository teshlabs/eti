import { writeFileSync } from "node:fs";
import { readBankSource, serialiseBank } from "./bank-source";

// Compiles problems/*.yaml and combinations/*.yaml into src/bank.generated.json, which is what the app imports.
const source = readBankSource();
if (source.errors.length > 0) {
  console.error(source.errors.join("\n"));
  process.exit(1);
}
writeFileSync(new URL("../src/bank.generated.json", import.meta.url), serialiseBank(source));
console.log(`Wrote ${source.problems.length} problems and ${source.combinations.length} combinations.`);
