# Instrument recognition: where it stands

Written at the end of the master-prompt round. It says what is built, what is measured (nothing
yet, and why), and what is next. No accuracy figure appears here because none has been measured on
real instruments; inventing one would break the "honest numbers" rule.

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

Tests: 77 in packages/ml, 239 in packages/dsp, 47 Python tests in training/. The replay evaluation
is unchanged (57 situations, agreement 100 percent, 0 unsafe), because the engine still reads the
old 13 groups.

## Not done, and why

- **Etí Church Bench has no audio.** The generator is finished and tested, but no source recording has
  been fetched: zenodo.org, freesound.org, commons.wikimedia.org and archive.org are blocked in the
  environment this was built in. So there is no "before" or "after" accuracy table, no thresholds chosen
  on a validation split, and no number to publish. The thresholds in entry-rules.ts are provisional and the
  output says so (`calibrated: false`).
- **No trained head.** training/heads.py trains the old 13-label head; a multi-label head over the
  contract entries needs the bench audio first. Nothing was shipped in its place.
- **Physics, fusion and depth are not yet wired into the live recogniser.** They are tested building blocks.
  Wiring needs the bench to decide, per entry, whether each source beats what it replaces; shipping them
  before that would claim accuracy that has not been measured.
- **Venue fingerprints** are matched by `matchFingerprint`, but the engine's line-check templates are not yet
  passed to it per frame; the engine's tracker was not changed.
- **Talking drum** is reachable only through its physics cue; the class-score rules never name it.

## What Daniel needs to do

1. Allow these hosts for the environment that fetches data: zenodo.org, freesound.org,
   commons.wikimedia.org (and archive.org if wanted).
2. Create a free Freesound API key (freesound.org, "Apply for an API key") and add it as a credential
   for that environment.
3. Record his church once, following docs/recording-guide-instruments.md, with consent.

Then: fetch sources and record each in docs/data-sources.md, build the library, run the bench, choose each
entry's threshold on the validation split, fit calibration, and only then wire physics, fusion and depth in
entry by entry where they beat the rules.

## The sentence Daniel may use

None yet. When the bench exists, `bench.public_sentence` builds it from measured numbers only, for example:
"On a benchmark of N hours of simulated church audio, Eti identifies X of Y church instruments with at
least Z% precision." It refuses to write one without a measured bench.
