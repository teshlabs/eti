# 0003: EfficientAT mn10 as the instrument head's ear, YAMNet kept beside it

Date: 2026-12-17. Status: accepted, behind a switch.

## Decision

The round 3 instrument head reads the embedding of EfficientAT's mn10_as instead of YAMNet's.
YAMNet keeps running for the moments and the round 2 rules. On each phone the worker times both
ears together at start; if their median is 40 ms a patch or more, a head trained the same way on
YAMNet's embedding runs instead and mn10 is not used. Setting `eti.recogniser` to `round2` in
storage restores the round 2 reading whole.

## Why

- **Licence.** EfficientAT is MIT licensed (Florian Schmid, 2022); the pre-trained weights come from
  the repository's GitHub releases and the README gives them no other licence.
  https://github.com/fschmid56/EfficientAT
- **Size and published accuracy** (the repository's table, AudioSet mAP): mn04_as 0.98 M
  parameters, 43.2; mn05_as 1.43 M, 44.3; mn10_as 4.88 M, 47.1. YAMNet is about 31.
- **Church Bench, same settings for every ear** (round 4: base bench, quiet labels masked under
  20 dB, 85 % validation floor, family-consistent claims, playback and reverb tails unknown).
  Entries named at 80 % precision with 50 % recall within 6 dB of the loudest part:

  | Ear | Named | Instrument entries claimed (50+ correct hops) | Their mean recall within 6 dB |
  | --- | --- | --- | --- |
  | YAMNet | 1 | 18 | 24 % |
  | mn04 | 5 | 27 | 36 % |
  | mn05 | 5 | 25 | 41 % |
  | mn10 | 7 | 28 | 43 % |

  mn10 wins on the bench. On the full 88.6 hour bench with the final settings the head alone names:
  mn10 10, mn04 8, YAMNet 4 (mn05 was not rerun there).
- **Budget.** docs/plan.md section 11 asks for ML under 40 ms a frame on a mid-range Android. The
  repository already holds YAMNet to that figure as a build-machine ceiling
  (`packages/ml/src/model.test.ts`) and leaves the phone figure as a field check. Build machine,
  ONNX Runtime Web, wasm, one thread, median per window (`training/scripts/ear_speed.cjs`): see the
  table in docs/church-bench-results.md. YAMNet and mn10 together fit under 40 ms there (10.2 and
  19.4 ms). Memory added on the build machine (`training/scripts/ear_memory.cjs`): YAMNet 118 MB,
  YAMNet and mn04 168 MB, YAMNet and mn10 248 MB; nothing tests the 150 MB budget today, and YAMNet
  alone already uses most of it by this measure, so a phone reporting under 4 GB keeps YAMNet alone. No phone
  was available, so the phone figure is not measured; the start-up timing makes the budget hold on
  the phone by construction, at the cost of the better head on a slow phone.

## Consequences

- One more model file (mn10.onnx, 24.0 MB, under Cloudflare's 25 MiB per-file limit), fetched once
  and cached by the service worker. The Android app carries it too.
- Each patch runs two models. On a phone that cannot fit both, the YAMNet head runs: fewer names,
  same safety.
- A future round could drop YAMNet entirely by moving the moments onto mn10's own AudioSet scores;
  that is in docs/later.md.
