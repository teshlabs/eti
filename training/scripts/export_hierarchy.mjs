// Writes the instrument hierarchy from packages/ml/src/instruments.ts as JSON, so training never keeps its own list.
// Run from the repo root: npx tsx training/scripts/export_hierarchy.mjs > training/hierarchy.json
import { INSTRUMENT_NODES } from "../../packages/ml/src/instruments.ts";
console.log(JSON.stringify(INSTRUMENT_NODES, null, 1));
