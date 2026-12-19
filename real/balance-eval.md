# Balance accuracy, real recordings

60 trials, methods shipped, app-frames, app-fine, shapes, shapes-fast, shapes-fast-8, fast-beta, fast6, fast6-beta. Error is each part's level against the voice, estimated minus true.

| Method | Part | Readings | Median error | 90% of readings within | Lean | Scatter | Within 3 dB | Correlation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| shipped | keys | 258 | 4.2 dB | 23.0 dB | -0.5 dB | 13.1 dB | 42% | 0.43 |
| shipped | bass | 258 | 2.0 dB | 22.7 dB | -2.1 dB | 11.3 dB | 64% | 0.59 |
| shipped | drums | 258 | 2.4 dB | 20.9 dB | -0.7 dB | 12.3 dB | 54% | 0.25 |
| app-frames | keys | 258 | 2.9 dB | 12.6 dB | +2.9 dB | 7.2 dB | 51% | 0.53 |
| app-frames | bass | 258 | 1.7 dB | 6.5 dB | +1.2 dB | 3.8 dB | 74% | 0.82 |
| app-frames | drums | 258 | 2.2 dB | 9.0 dB | +1.5 dB | 5.3 dB | 61% | 0.52 |
| app-fine | keys | 258 | 2.4 dB | 11.7 dB | +1.8 dB | 6.4 dB | 57% | 0.65 |
| app-fine | bass | 258 | 1.5 dB | 4.7 dB | +0.6 dB | 3.2 dB | 75% | 0.88 |
| app-fine | drums | 258 | 1.9 dB | 8.7 dB | +0.8 dB | 4.8 dB | 64% | 0.61 |
| shapes | keys | 258 | 3.3 dB | 13.1 dB | -0.1 dB | 21.5 dB | 47% | 0.30 |
| shapes | bass | 258 | 1.6 dB | 7.6 dB | -1.0 dB | 8.9 dB | 71% | 0.65 |
| shapes | drums | 258 | 2.5 dB | 12.6 dB | -1.7 dB | 15.6 dB | 56% | 0.22 |
| shapes-fast | keys | 258 | 3.7 dB | 12.4 dB | +3.0 dB | 9.3 dB | 46% | 0.38 |
| shapes-fast | bass | 258 | 1.9 dB | 7.2 dB | +1.4 dB | 4.0 dB | 69% | 0.80 |
| shapes-fast | drums | 258 | 2.4 dB | 9.8 dB | +1.7 dB | 5.6 dB | 57% | 0.49 |
| shapes-fast-8 | keys | 258 | 3.0 dB | 12.7 dB | +2.9 dB | 8.9 dB | 50% | 0.39 |
| shapes-fast-8 | bass | 258 | 1.4 dB | 6.1 dB | +1.2 dB | 3.3 dB | 73% | 0.86 |
| shapes-fast-8 | drums | 258 | 2.3 dB | 7.8 dB | +1.6 dB | 4.6 dB | 56% | 0.60 |
| fast-beta | keys | 258 | 3.3 dB | 11.0 dB | +2.7 dB | 7.1 dB | 48% | 0.56 |
| fast-beta | bass | 258 | 1.6 dB | 5.5 dB | +1.3 dB | 3.6 dB | 71% | 0.84 |
| fast-beta | drums | 258 | 2.0 dB | 7.9 dB | +1.3 dB | 5.0 dB | 61% | 0.57 |
| fast6 | keys | 258 | 2.9 dB | 12.3 dB | +2.4 dB | 6.7 dB | 51% | 0.62 |
| fast6 | bass | 258 | 1.3 dB | 4.7 dB | +0.8 dB | 3.2 dB | 78% | 0.88 |
| fast6 | drums | 258 | 1.8 dB | 9.1 dB | +1.1 dB | 5.1 dB | 63% | 0.57 |
| fast6-beta | keys | 258 | 2.7 dB | 11.0 dB | +2.0 dB | 6.3 dB | 54% | 0.65 |
| fast6-beta | bass | 258 | 1.5 dB | 5.3 dB | +0.6 dB | 3.3 dB | 72% | 0.88 |
| fast6-beta | drums | 258 | 1.9 dB | 8.3 dB | +0.8 dB | 5.0 dB | 65% | 0.59 |

## The advice itself

When a part reads past where it belongs in a song (10 dB to 1 dB under the voice) by more than the margin, Etí would say to turn it down or bring it up. Right means the part truly was past that edge.

| Method | Part | Margin | Turn it down, right | Bring it up, right | Truly out of place, caught |
| --- | --- | --- | --- | --- | --- |
| app-frames | keys | 2 dB | 82% of 34 | 83% of 23 | 28% of 166 |
| app-frames | keys | 4 dB | 93% of 14 | 78% of 18 | 16% of 166 |
| app-frames | keys | 6 dB | 100% of 6 | 71% of 7 | 7% of 166 |
| app-frames | keys | 8 dB | 100% of 1 | 67% of 6 | 3% of 166 |
| app-frames | bass | 2 dB | 84% of 70 | 100% of 23 | 51% of 161 |
| app-frames | bass | 4 dB | 79% of 42 | 100% of 11 | 27% of 161 |
| app-frames | bass | 6 dB | 100% of 16 | 100% of 4 | 12% of 161 |
| app-frames | bass | 8 dB | 100% of 7 | 100% of 3 | 6% of 161 |
| app-frames | drums | 2 dB | 47% of 32 | 62% of 21 | 23% of 123 |
| app-frames | drums | 4 dB | 44% of 16 | 50% of 10 | 10% of 123 |
| app-frames | drums | 6 dB | 33% of 9 | 0% of 3 | 2% of 123 |
| app-frames | drums | 8 dB | 67% of 3 | 0% of 2 | 2% of 123 |
| app-fine | keys | 2 dB | 88% of 33 | 82% of 39 | 37% of 166 |
| app-fine | keys | 4 dB | 88% of 16 | 74% of 23 | 19% of 166 |
| app-fine | keys | 6 dB | 89% of 9 | 71% of 14 | 11% of 166 |
| app-fine | keys | 8 dB | 100% of 2 | 70% of 10 | 5% of 166 |
| app-fine | bass | 2 dB | 88% of 65 | 100% of 35 | 57% of 161 |
| app-fine | bass | 4 dB | 89% of 28 | 100% of 27 | 32% of 161 |
| app-fine | bass | 6 dB | 88% of 16 | 100% of 14 | 17% of 161 |
| app-fine | bass | 8 dB | 100% of 8 | 100% of 6 | 9% of 161 |
| app-fine | drums | 2 dB | 73% of 33 | 60% of 30 | 34% of 123 |
| app-fine | drums | 4 dB | 56% of 18 | 50% of 14 | 14% of 123 |
| app-fine | drums | 6 dB | 80% of 5 | 38% of 8 | 6% of 123 |
| app-fine | drums | 8 dB | - | 40% of 5 | 2% of 123 |
