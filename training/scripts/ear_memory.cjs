// Model memory added by each ear set, on the build machine: node training/scripts/ear_memory.cjs MODEL.onnx [MODEL.onnx ...]
const fs = require("fs");
const ort = require("onnxruntime-web/wasm");
ort.env.wasm.numThreads = 1;
(async () => {
  const before = process.memoryUsage();
  const paths = process.argv.slice(2);
  for (const p of paths) {
    const s = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(p)), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
    const feeds = p.includes("yamnet") ? { patches: new ort.Tensor("float32", new Float32Array(96 * 64), [1, 96, 64]) } : { audio: new ort.Tensor("float32", new Float32Array(30720), [1, 30720]) };
    await s.run(feeds);
  }
  const after = process.memoryUsage();
  console.log(paths.map((p) => p.split("/").pop()).join("+"), "arrayBuffers MB", ((after.arrayBuffers - before.arrayBuffers) / 1e6).toFixed(0), "rss delta MB", ((after.rss - before.rss) / 1e6).toFixed(0));
})();
