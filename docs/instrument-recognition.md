# Instrument recognition: where it stands

Written at the end of the master-prompt round and updated after the first bench run. It says what is
built, what is measured (docs/church-bench-results.md has the table) and what is next. Every figure
quoted comes from that run.

## Built and tested

| Step | What | Where |
| --- | --- | --- |
| 1. Contract | Hierarchy of family, instrument, part (10 families, 60 plus entries); each entry declares the deepest level it can reach today; one frame report shape (what is playing, at what depth, with what confidence and level, "not sure", or unknown); a validator; an adapter so the old 13-group recogniser keeps feeding the engine | packages/ml/src/instruments.ts, instrument-adapter.ts |
| 2. Measure | Pipeline that runs the shipped model (apps/web/public/models/yamnet.onnx) through the Python front end that is tested against the same reference fixture as the app, writes class scores, applies the app's own rules in TypeScript and scores per entry, per family, by signal-to-noise (settings recorded per piece) and by level in the mix | training/eti_training/measure.py, scripts/predict_rules.mjs, score_bench.py, bench.py |
| 3. Synthetic church | Generator: source library with licence gate, split by source recording per entry (an entry with fewer than three recordings is reported as having no test material), church arrangements with entrances and exits, PA, room, phone microphone with automatic gain, congregation and handling noise at chosen signal-to-noise, answer key per 0.48 s hop with level relative to the mix | training/eti_training/church.py |
| 4. Rules | Brass, saxophone, flute and clarinet are separate entries; classes the old rules ignored are heard (flute, clarinet, cello, double bass, drum machine, cowbell, gong, harmonica, accordion, clapping, crowd); one threshold per entry, set to favour precision; near-ties between siblings (trumpet against saxophone) collapse to the family; faint scores say "not sure" | packages/ml/src/entry-rules.ts |
| 5. Physics | Pitch (YIN), pitch contour, glide after a strike with a vibrato guard and a talking-drum score, attack and decay, spectral centroid and flatness, onset finding and regularity, each tested on synthetic signals with known answers | packages/dsp/src/instrument-physics.ts |
| 5. Fusion | Log-odds fusion of rules, trained head, physics and venue evidence (missing sources stay silent), Platt calibration with error measure, venue fingerprint match against line-check templates (level removed, shape compared) | packages/ml/src/fusion.ts |
| 6. Depth | Deepest depth the evidence supports ("Drums", then "Drum kit", then "Hi-hat"), capped by what the entry declares it can reach, with a smoother that deepens slowly and shallows at once | packages/ml/src/fusion.ts |
| 7. Real churches | Recording guide and a script that turns a multitrack session plus the phone recording into a labelled key, with automatic alignment | docs/recording-guide-instruments.md, training/scripts/session_to_bench.py, eti_training/session.py |
| Display | Live shows a Hearing strip read from the contract, with a dashed "not sure" state | apps/web/src/ui/Hearing.svelte |

Tests: 91 in packages/ml, 239 in packages/dsp, 37 Python tests in training/ (one needs onnx and runs in CI only). The replay evaluation
is unchanged (57 situations, agreement 100 percent, 0 unsafe), because the engine still reads the
old 13 groups.

## Not done, and why

- **Etí Church Bench has audio now, but only a little.** 551 real clips from FSD50K, 26 entries. It
  produced the first honest table: docs/church-bench-results.md. Fourteen hierarchy entries have no test
  material; their thresholds stay provisional (`calibrated: false`).
- **The head is trained, and weak.** `training/eti_training/head.py` is a multi-label logistic head over
  the embedding. It lifted recall a lot (within 3 dB of the loudest: 20% to 32%) but names only six
  entries well enough to speak for them. Organ, piano, bass, electric guitar and hi-hat are not among them.
- **Fusion and depth are wired into the live recogniser** (rules, calibrated, trained head, depth smoother:
  `createRecogniser({ calibration })`, `createFusedReader`). The app loads
  `public/models/church-calibration.json`; without it, behaviour is exactly the provisional rules.
  Only entries that measured at 70% precision or better are named with confidence. **Physics cues are
  not wired**: the bench did not show they beat the rules on the entries that are held back, and no
  test material exists for the entries they are meant to help (talking drum, shekere).
- **The engine still reads the older 13 groups.** Only the Hearing strip reads the fused frame, so
  advice and the replay evaluation did not change.
- **Venue fingerprints** are matched by `matchFingerprint`, but the engine's line-check templates are not yet
  passed to it per frame.
- **Talking drum** is reachable only through its physics cue; the class-score rules never name it.
- **Nothing has been run on a real church.** The bench is real instruments in a simulated church.

## What Daniel needs to do

1. Allow these hosts for the environment that fetches data: zenodo.org, freesound.org,
   commons.wikimedia.org. (huggingface.co and archive.org were already reachable.)
2. Create a free Freesound API key (freesound.org, "Apply for an API key") and add it as a credential
   for that environment. Saxophone, flute, clarinet, cello, congas, djembe, talking drum and choir
   need it: FSD50K has none of them.
3. Record his church once, following docs/recording-guide-instruments.md, with consent.

Then: fetch those sources and record each in docs/data-sources.md, rerun the bench
(`docs/church-bench-results.md`, "To repeat it"), and ship the new calibration. Physics cues go in entry by
entry where they beat the rules.

## The sentence Daniel may use

"On a benchmark of 0.7 hours of simulated church audio, Eti identifies 4 of 26 church instruments with at
least 70% precision." Built by `bench.public_sentence` from the measured run; no stronger sentence is true.
