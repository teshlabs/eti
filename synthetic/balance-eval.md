# Balance accuracy, synthetic

20 trials, methods shipped, app-frames, app-fine, shapes, shapes-fast, shapes-fast-8, fast-beta, fast6, fast6-beta. Error is each part's level against the voice, estimated minus true.

| Method | Part | Readings | Median error | 90% of readings within | Lean | Scatter | Within 3 dB | Correlation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| shipped | keys | 260 | 4.0 dB | 12.0 dB | -1.1 dB | 9.3 dB | 38% | 0.45 |
| shipped | bass | 260 | 2.0 dB | 9.8 dB | -2.5 dB | 7.0 dB | 63% | 0.79 |
| shipped | drums | 260 | 1.3 dB | 5.6 dB | -1.3 dB | 6.4 dB | 80% | 0.71 |
| app-frames | keys | 260 | 2.8 dB | 9.1 dB | +2.4 dB | 4.4 dB | 52% | 0.51 |
| app-frames | bass | 260 | 2.1 dB | 6.3 dB | +1.1 dB | 3.7 dB | 67% | 0.78 |
| app-frames | drums | 260 | 1.4 dB | 5.2 dB | -0.1 dB | 3.4 dB | 75% | 0.75 |
| app-fine | keys | 260 | 3.2 dB | 7.9 dB | +1.9 dB | 4.1 dB | 47% | 0.58 |
| app-fine | bass | 260 | 2.1 dB | 5.5 dB | +0.1 dB | 3.2 dB | 67% | 0.84 |
| app-fine | drums | 260 | 1.2 dB | 4.4 dB | +0.8 dB | 2.6 dB | 80% | 0.82 |
| shapes | keys | 260 | 3.3 dB | 10.3 dB | +2.9 dB | 5.0 dB | 44% | 0.35 |
| shapes | bass | 260 | 1.5 dB | 5.1 dB | +1.1 dB | 3.1 dB | 75% | 0.85 |
| shapes | drums | 260 | 1.5 dB | 4.0 dB | +0.5 dB | 3.1 dB | 83% | 0.80 |
| shapes-fast | keys | 260 | 3.1 dB | 9.8 dB | +2.5 dB | 4.8 dB | 49% | 0.37 |
| shapes-fast | bass | 260 | 2.2 dB | 6.2 dB | +1.5 dB | 3.2 dB | 65% | 0.83 |
| shapes-fast | drums | 260 | 1.4 dB | 5.2 dB | +0.1 dB | 2.9 dB | 75% | 0.80 |
| shapes-fast-8 | keys | 260 | 2.5 dB | 8.1 dB | +2.1 dB | 4.0 dB | 54% | 0.60 |
| shapes-fast-8 | bass | 260 | 2.2 dB | 8.2 dB | +2.7 dB | 3.4 dB | 64% | 0.81 |
| shapes-fast-8 | drums | 260 | 1.3 dB | 4.4 dB | -0.3 dB | 2.6 dB | 83% | 0.85 |
| fast-beta | keys | 260 | 2.7 dB | 9.6 dB | +2.4 dB | 4.7 dB | 52% | 0.41 |
| fast-beta | bass | 260 | 2.0 dB | 5.9 dB | +1.5 dB | 3.0 dB | 66% | 0.85 |
| fast-beta | drums | 260 | 1.5 dB | 4.7 dB | +0.6 dB | 3.3 dB | 78% | 0.74 |
| fast6 | keys | 260 | 3.5 dB | 8.7 dB | +2.6 dB | 4.2 dB | 45% | 0.56 |
| fast6 | bass | 260 | 2.2 dB | 5.5 dB | -0.1 dB | 3.5 dB | 63% | 0.79 |
| fast6 | drums | 260 | 1.2 dB | 4.3 dB | +0.7 dB | 2.3 dB | 84% | 0.87 |
| fast6-beta | keys | 260 | 3.2 dB | 7.6 dB | +2.1 dB | 4.1 dB | 47% | 0.58 |
| fast6-beta | bass | 260 | 2.1 dB | 5.3 dB | +0.5 dB | 3.2 dB | 67% | 0.84 |
| fast6-beta | drums | 260 | 1.2 dB | 3.8 dB | +0.6 dB | 2.2 dB | 83% | 0.88 |

## The advice itself

When a part reads past where it belongs in a song (10 dB to 1 dB under the voice) by more than the margin, Etí would say to turn it down or bring it up. Right means the part truly was past that edge.

| Method | Part | Margin | Turn it down, right | Bring it up, right | Truly out of place, caught |
| --- | --- | --- | --- | --- | --- |
| app-frames | keys | 2 dB | 52% of 29 | 100% of 2 | 14% of 122 |
| app-frames | keys | 4 dB | 50% of 8 | - | 3% of 122 |
| app-frames | keys | 6 dB | 100% of 1 | - | 1% of 122 |
| app-frames | keys | 8 dB | - | - | 0% of 122 |
| app-frames | bass | 2 dB | 100% of 22 | 89% of 38 | 41% of 136 |
| app-frames | bass | 4 dB | 100% of 6 | 100% of 25 | 23% of 136 |
| app-frames | bass | 6 dB | 100% of 2 | 100% of 18 | 15% of 136 |
| app-frames | bass | 8 dB | - | 100% of 15 | 11% of 136 |
| app-frames | drums | 2 dB | 96% of 26 | 48% of 21 | 38% of 91 |
| app-frames | drums | 4 dB | 100% of 13 | 50% of 12 | 21% of 91 |
| app-frames | drums | 6 dB | 100% of 5 | 60% of 5 | 9% of 91 |
| app-frames | drums | 8 dB | - | 67% of 3 | 2% of 91 |
| app-fine | keys | 2 dB | 67% of 21 | - | 11% of 122 |
| app-fine | keys | 4 dB | 80% of 10 | - | 7% of 122 |
| app-fine | keys | 6 dB | 100% of 1 | - | 1% of 122 |
| app-fine | keys | 8 dB | - | - | 0% of 122 |
| app-fine | bass | 2 dB | 100% of 21 | 82% of 45 | 43% of 136 |
| app-fine | bass | 4 dB | 100% of 12 | 97% of 34 | 33% of 136 |
| app-fine | bass | 6 dB | 100% of 6 | 100% of 14 | 15% of 136 |
| app-fine | bass | 8 dB | 100% of 1 | 100% of 9 | 7% of 136 |
| app-fine | drums | 2 dB | 86% of 22 | 75% of 8 | 27% of 91 |
| app-fine | drums | 4 dB | 100% of 15 | 0% of 1 | 16% of 91 |
| app-fine | drums | 6 dB | 100% of 8 | - | 9% of 91 |
| app-fine | drums | 8 dB | - | - | 0% of 91 |
