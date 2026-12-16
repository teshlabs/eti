# Etí Church Bench: first real run

Run on 2026-12-16 with `training/scripts/run_bench.py` over real downloaded recordings (551 clips,
records in docs/data-sources.md), scored on pieces made only from recordings the head and the
thresholds never saw. Everything below is the output of that run, not an estimate.

## What was measured, exactly

- **Audio.** 551 CC0 and CC BY clips from FSD50K, 26 entries, 12 to 24 clips each. Silence inside a
  clip was cut. The 26 entries with material are in the table. Fourteen more entries in the
  hierarchy (saxophone, flute, clarinet, cello, double bass, congas, djembe, talking drum, choir and
  others) have **no test material**: FSD50K has no clips for them. They are not scored, and nothing
  below says anything about them.
- **Church.** The simulated church in `eti_training/church.py`: entries and exits over 40 second
  pieces, PA, room, phone microphone with automatic gain, congregation and handling noise. The key is
  per 0.48 s frame, with the level of each part relative to the mix.
- **Splits.** Each entry's recordings are split by recording into train, validation and test. 160
  training pieces, 60 validation, 60 test. The test split is 4,920 frames (0.67 hours).
- **Three readings of the same frames.** *Before*: the provisional rules from the earlier round, one
  threshold per entry, unchanged. *Rules*: the same rules with each entry's threshold chosen on the
  validation split (the lowest that reaches 80 percent precision) and Platt calibration. *Fused*: the
  rules, calibrated, fused with a small trained head over YAMNet's embedding, with a fused threshold
  chosen the same way (`packages/ml/src/live-fusion.ts`).
- **Truth** is path-based: a snare playing counts for "Drum kit" and for "Drums" too.

## The accuracy table

Precision is the share of frames Etí named an entry for that really had it. Recall is the share of
frames that really had it that Etí named. "n/a" means Etí never named it. Frames is how many test
frames really had the entry.

### Depth: part

| Entry | Recordings | Precision before | Precision rules | Precision fused | Recall before | Recall rules | Recall fused | Frames |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cymbals | 21 | n/a | n/a | 81% | 0% | 0% | 16% | 415 |
| hi-hat | 13 | n/a | n/a | n/a | 0% | 0% | 0% | 279 |
| kick | 22 | n/a | n/a | 38% | 0% | 0% | 5% | 186 |
| snare | 21 | n/a | n/a | 84% | 0% | 0% | 18% | 486 |

### Depth: instrument

| Entry | Recordings | Precision before | Precision rules | Precision fused | Recall before | Recall rules | Recall fused | Frames |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accordion | 24 | 100% | 92% | 87% | 25% | 34% | 37% | 212 |
| acoustic-guitar | 24 | 100% | 92% | 100% | 2% | 8% | 10% | 160 |
| acoustic-piano | 24 | 100% | 100% | 100% | 0% | 0% | 0% | 422 |
| agogo-cowbell | 19 | 67% | 71% | 83% | 0% | 2% | 1% | 418 |
| cello |  | 0% | 0% | 0% | n/a | n/a | n/a | 0 |
| choir |  | 0% | 0% | 0% | n/a | n/a | n/a | 0 |
| clapping | 24 | 80% | 80% | 59% | 2% | 2% | 13% | 457 |
| clarinet |  | 0% | 0% | 0% | n/a | n/a | n/a | 0 |
| crowd | 24 | 100% | 100% | 100% | 0% | 0% | 0% | 422 |
| double-bass |  | 0% | 0% | 0% | n/a | n/a | n/a | 0 |
| electric-bass | 24 | n/a | n/a | n/a | 0% | 0% | 0% | 450 |
| electric-guitar | 24 | n/a | n/a | n/a | 0% | 0% | 0% | 254 |
| electric-piano |  | 0% | 0% | 0% | n/a | n/a | n/a | 0 |
| electronic-kit |  | 0% | 0% | 0% | n/a | n/a | n/a | 0 |
| flute |  | 0% | 0% | 0% | n/a | n/a | n/a | 0 |
| gong | 24 | n/a | 0% | 0% | 0% | 0% | 0% | 308 |
| hand-drum | 12 | n/a | n/a | n/a | 0% | 0% | 0% | 470 |
| harmonica | 24 | 92% | 79% | 64% | 19% | 24% | 27% | 245 |
| kit | 24 | 97% | 93% | 79% | 18% | 28% | 58% | 1661 |
| lead-vocal | 24 | 75% | 91% | 64% | 1% | 9% | 30% | 335 |
| maracas |  | 0% | 0% | 0% | n/a | n/a | n/a | 0 |
| organ | 24 | 0% | 0% | 0% | 0% | 0% | 0% | 251 |
| shaker | 24 | n/a | n/a | 47% | 0% | 0% | 64% | 206 |
| speech | 24 | 62% | 46% | 68% | 44% | 52% | 45% | 270 |
| tambourine | 22 | 70% | 100% | 71% | 2% | 1% | 2% | 320 |
| trumpet | 13 | 100% | 100% | 41% | 5% | 5% | 6% | 114 |
| violin |  | 0% | 0% | 0% | n/a | n/a | n/a | 0 |

### Depth: family

| Entry | Recordings | Precision before | Precision rules | Precision fused | Recall before | Recall rules | Recall fused | Frames |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bass | 24 | n/a | n/a | n/a | 0% | 0% | 0% | 450 |
| drums | 99 | 96% | 92% | 78% | 20% | 30% | 59% | 1661 |
| guitars | 48 | 63% | 67% | 100% | 3% | 3% | 4% | 403 |
| horns | 15 | 100% | 73% | 64% | 1% | 1% | 12% | 603 |
| keys | 24 | 100% | 38% | 38% | 0% | 1% | 1% | 970 |
| other | 96 | 99% | 95% | 85% | 10% | 12% | 20% | 1178 |
| percussion | 101 | 34% | 58% | 71% | 9% | 3% | 36% | 1467 |
| strings | 19 | 2% | 2% | 2% | 0% | 0% | 0% | 332 |
| voices | 48 | 86% | 69% | 66% | 28% | 39% | 43% | 605 |
| woodwind | 14 | 67% | 42% | 60% | 3% | 3% | 2% | 159 |

### How loud in the mix (instrument depth)

| Level | Recall before | Recall rules | Recall fused | Frames |
| --- | --- | --- | --- | --- |
| -3..99 dB | 15% | 20% | 32% | 3336 |
| -12..-3 dB | 2% | 5% | 17% | 2663 |
| -40..-12 dB | 1% | 2% | 5% | 976 |

## What it says, plainly

- **Fusion helps, and not enough.** Across levels the fused reading finds more than half again as much as
  the rules alone, and the rules alone find more than the provisional reading did: recall for anything
  within 3 dB of the loudest rose from 15% to 20% to 32% (before, rules, fused). Anything quieter than
  that in the mix is mostly missed: 17% for 3 to 12 dB under the loudest and 5% for more than 12 dB
  under.
- **Drums are the strong family.** The drum kit is named in 58% of the frames it is in, at 79% precision;
  accordion at 87% precision; snare and cymbals at 84% and 81% precision when named at part depth,
  but found in only 18% and 16% of the frames they are in.
- **Many entries are not reliable yet.** Organ, acoustic piano, electric bass, electric guitar, gong,
  hand drums and hi-hat are almost never named; trumpet, clapping, harmonica, lead vocal and speech are named with
  41% to 68% precision. A YAMNet class score and a 1,024-number embedding, on this much material, do not
  separate them. Those entries need more recordings per entry, real church audio, and probably a
  better head, which the order in docs/instrument-recognition.md already says.
- **Speech against singing** is the weakest pair that matters most: the head cannot yet separate a
  spoken voice from a sung one with enough precision to name either (68% and 64%).
- **The bench is simulated.** It is real instruments in a simulated church. It has not been run on a real
  church recording. Real rooms will be harder than the simulation; the numbers here are not a promise.

## What the app does with it

`apps/web/public/models/church-calibration.json` (212 KB) holds the thresholds, calibration and head
weights. `training/scripts/ship_calibration.py` writes it from a run and only lets an entry be named
with confidence when its fused precision on the test split is at least 70% **and** it was right in at
least 20 test frames. Six entries pass: drum kit, snare, cymbals, accordion, and the families Drums and
Percussion. Fourteen are held back and read by the provisional rules, with `calibrated: false`
(speech, lead vocal, acoustic guitar, tambourine, cowbell, trumpet, harmonica, clapping, Guitars, Horns,
Woodwind, Voices, kick, shaker). Held-back reasons are in the run's `shipped.json`.

The Hearing strip on Live reads this fused frame, with the depth smoother (a deeper name only after it
has held for three frames, a shallower one at once). The engine still reads the older 13-group
readings, so advice and the replay evaluation are unchanged.

## The sentence Daniel may use

Built by `bench.public_sentence` from the numbers above, and no stronger:

> On a benchmark of 0.7 hours of simulated church audio, Eti identifies 4 of 26 church instruments with
> at least 70% precision.

It is true and it is small. It will not be larger until more is recorded.

## To repeat it

```
python3 training/scripts/fetch_sources.py <audio dir>
python3 training/scripts/run_bench.py <audio dir> <out dir>
PYTHONPATH=training python3 training/scripts/ship_calibration.py <out dir> apps/web/public/models/church-calibration.json
```
