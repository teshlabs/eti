// Ear speed on the build machine: one window through ONNX Runtime Web, wasm, one thread, as the app runs it.
// node training/scripts/ear_speed.cjs yamnet | /path/to/mn10.onnx
// The phone is the real test (docs/later.md); this is the same ceiling model.test.ts holds YAMNet to.
const fs = require("fs");
const ort = require("onnxruntime-web/wasm");
ort.env.wasm.numThreads = 1;
async function bench(path, feeds, runs) {
  const s = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(path)), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  for (let i = 0; i < 3; i++) await s.run(feeds());
  const t = []; 
  for (let i = 0; i < runs; i++) { const a = performance.now(); await s.run(feeds()); t.push(performance.now() - a); }
  t.sort((a, b) => a - b);
  const mem = process.memoryUsage();
  console.log(path.split("/").pop(), "median ms", t[runs >> 1].toFixed(1), "p95", t[Math.floor(runs * 0.95)].toFixed(1), "rss MB", (mem.rss / 1e6).toFixed(0), "file MB", (fs.statSync(path).size / 1e6).toFixed(1));
}
(async () => {
  const which = process.argv[2];
  if (which === "yamnet") await bench("/home/user/eti/apps/web/public/models/yamnet.onnx", () => ({ patches: new ort.Tensor("float32", new Float32Array(96 * 64).map(() => Math.random() - 4), [1, 96, 64]) }), 40);
  else await bench(which, () => ({ audio: new ort.Tensor("float32", new Float32Array(30720).map(() => Math.random() * 0.1 - 0.05), [1, 30720]) }), 40);
})();
