import type { Infer } from "./recognise";

/**
 * Runs the YAMNet ONNX file. ONNX Runtime is passed in, not imported, because the browser
 * worker, Node tests and the replay tool each load a different build of it.
 */

interface OrtTensorLike {
  readonly data: unknown;
}
export interface OrtLike {
  InferenceSession: {
    create(model: Uint8Array, options?: { executionProviders?: string[]; graphOptimizationLevel?: string }): Promise<{
      run(feeds: Record<string, OrtTensorLike>): Promise<Record<string, OrtTensorLike>>;
      release(): Promise<void>;
    }>;
  };
  Tensor: new (type: "float32", data: Float32Array, dims: readonly number[]) => OrtTensorLike;
}

export interface YamnetRunner {
  infer: Infer;
  dispose(): Promise<void>;
}

export async function createYamnetRunner(ort: OrtLike, model: Uint8Array): Promise<YamnetRunner> {
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  return {
    async infer(patches, count) {
      const output = await session.run({ patches: new ort.Tensor("float32", patches, [count, 96, 64]) });
      const scores = output["scores"]?.data;
      const embeddings = output["embeddings"]?.data;
      if (!(scores instanceof Float32Array) || !(embeddings instanceof Float32Array)) throw new Error("The model did not return scores and embeddings");
      return { scores, embeddings };
    },
    dispose: () => session.release(),
  };
}
