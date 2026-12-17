# Fitting recognition on the phone (round 4, item 2)

## What the 248 MB was

docs/church-bench-results.md reports 248 MB for YAMNet plus EfficientAT mn10. That figure is the rise
in the resident memory of a Node process that loads ONNX Runtime Web (wasm, one thread) and the
models (`training/scripts/ear_memory.cjs`), on the build machine. Measured again on 17 Dec 2026, five
fresh processes per line, rise in resident memory in MB:

| What was loaded | Runs | Median |
| --- | --- | --- |
| ONNX Runtime Web with a one-node model (the runtime alone) | 91, 91, 92 | 91 |
| YAMNet | 121, 122, 123, 122, 121 | 122 |
| mn10 | 280, 258, 272 (arena on); 257, 251, 275 (arena off) | about 265 |
| YAMNet then mn10 (what Live loads) | 220, 212, 200, 202, 219 | 212 |

So about 91 MB of every figure is the runtime itself (the compiled wasm and its heap), not the
models; the models add roughly 30 MB (YAMNet) to 120 MB (both). The order matters because the wasm
heap grows in steps and never shrinks. None of this was measured on a phone.

## What was tried

| Change | Memory (YAMNet then mn10, median of 5) | Speed (build machine, ms a window) | Outputs against the float model |
| --- | --- | --- | --- |
| Float models (shipping) | 212 MB | YAMNet 21.6 measured with int8 below; mn10 47.6 | identical |
| Memory arena and pattern off | 213 MB | not changed | identical |
| int8 weights on MatMul and Gemm (dynamic quantisation, onnxruntime 1.29) | 205 MB | mn10 40.8 | cosine at least 0.9998 on 8 random windows; YAMNet's top 5 on Google's reference signal unchanged, but scores move by up to 0.006, outside the 0.0005 the reference test holds |
| int8 weights on Conv too | 213 to 275 MB | mn10 44.0 | YAMNet cosine falls to 0.85: rejected |

Files: YAMNet 14.9 MB to 13.3 MB, mn10 24.0 MB to 13.9 MB with the MatMul version.

## Decision

The float models stay. Quantising saves almost no memory on the build machine (the activations and
the runtime dominate, not the weights), it moves the scores the trained head and the calibration were
fitted to, and the church bench could not be re-run in this session to prove the reading is no worse.
The handoff says no accuracy loss, so nothing was swapped.

What already holds memory down, and stays:
- The models load only when Live starts and the worker that holds them is ended when Live stops, so
  the wasm heap is given back between services (apps/web/src/lib/recognition.ts).
- A phone that reports under 4 GB of memory runs YAMNet alone with its own head, and a phone too slow
  for both ears in 40 ms falls back the same way (apps/web/src/ml-worker.ts).

## The self-test

About, with Developer mode on, has Run self-test. On the phone it measures:
- the measuring engine on 10 s of noise, as a share of real time (budget 30%);
- YAMNet and mn10, each the median of 15 windows after a warm-up, and both together (budget 40 ms);
- memory: in the Android app, the main process (Android's proportional set size) and the fall in the
  phone's free memory while the models load, which includes the web view's renderer where wasm runs;
  in a browser only Chrome's JavaScript heap, which leaves wasm out and is labelled so;
- battery: the level now, and the drain per hour since the last self-test when the phone was not
  charging and at least 10 minutes passed (budget 8% an hour).

That screen gives the first phone figures. Until Daniel runs it on the S21 FE, whether recognition
fits in 150 MB on the phone is not known.
