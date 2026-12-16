# Build prompt: Etí hears every instrument in a church, and proves it

This is the one piece of work allowed to change packages/ml, the engine's
instrument tracking (packages/engine/src/instrument-tracker.ts) and training/.
Read CLAUDE.md, docs/plan.md, docs/v1.md, docs/engine-audit.md, training/README.md
and packages/ml/src/interim.ts first. Work through every step without stopping
to ask; one idea per commit; open the pull request early; Daniel merges.

The goal: for the instruments used in churches, Etí says what is playing, as
accurately as the evidence allows, through a PA, in a reverberant room, on a
phone microphone, with a congregation, in real time, on the phone, and with a
published, reproducible accuracy figure behind every claim.

## 0. Rules that hold throughout

- **Data must be legal to use.** Never download from YouTube or any site whose
  terms forbid it; that includes "just for analysis". Use only openly licensed
  sources, recorded in docs/data-sources.md with the licence of every file or
  set. Models that ship in the app are trained only on data licensed for
  commercial use (CC0, CC BY, or Daniel's own recordings with consent).
  Data licensed non-commercially (CC BY-NC) may be used for evaluation only,
  never for shipped weights. Never commit audio to the repo.
- **Honest output.** Etí never claims an instrument it has not earned the
  confidence to claim. When the evidence supports only the family ("drums"),
  it says the family, not a guess at the part ("hi-hat").
- **Honest numbers.** Every accuracy figure says what it was measured on.
  Figures from the synthetic church are labelled as such until real church
  recordings confirm them.
- **The app keeps working at every commit.** The engine, balance advice and
  Live keep running on whatever the recogniser outputs. The replay eval
  (tools/replay) must not lose agreement or safety at any step.
- Stay within the on-device budgets in docs/plan.md section 11.

## 1. The church instrument list

Define it in packages/ml as a hierarchy (family, instrument, part), the single
source every other package and screen reads. At least:

- **Voices:** lead vocal, backing vocals, choir, congregation singing,
  speech (preaching, announcements, prayer).
- **Keys:** acoustic piano, electric piano, organ (pipe and drawbar),
  synth pads and strings pads, synth lead.
- **Guitars:** acoustic guitar, electric guitar rhythm, electric guitar lead.
- **Bass:** electric bass, synth or keyboard bass.
- **Drum kit:** kick, snare, hi-hat, toms, cymbals (crash and ride),
  electronic kit and drum machine.
- **Percussion:** congas, bongos, djembe, cajón, tambourine, shaker,
  shekere, maracas, agogo and cowbell, gong, talking drum (dùndún and
  gangan), other hand drums.
- **Horns:** trumpet, trombone, saxophone (alto and tenor), flugelhorn.
- **Woodwind:** flute, clarinet.
- **Strings:** violin, viola, cello, double bass.
- **Other:** harmonica, accordion, playback and backing tracks from the aux
  input, congregation clapping, crowd.

Each entry declares the deepest level Etí can currently report for it, which
steps 4 to 6 raise as evidence comes in.

## 2. Measure today, before changing anything

Build a reproducible evaluation in training/ that runs exactly the model the
app ships (apps/web/public/models/yamnet.onnx, with packages/ml's front end
reproduced exactly; prove they match on fixtures) and reports precision,
recall and F1 per entry and per family, frame by frame.

Report today's interim rules (interim.ts) on it. Known weaknesses to confirm
or refute with numbers: saxophone and trumpet merged into one "horns" group,
classes the model knows but the code ignores (Flute, Clarinet, Cello, Double
bass, Drum machine, Drum roll, Timpani, Cowbell, Gong, Mallet percussion,
Harmonica, Accordion, Clapping and others), one presence threshold of 0.2 for
every group, and talking drum unsupported.

## 3. The synthetic church: test data with known answers

The key idea. A real church recording only tells you what was playing if
someone labels it. A mix built from separate instrument recordings tells you
exactly what plays in every frame, for free, at any scale.

Build a generator in training/ that:

1. **Collects isolated instruments** from openly licensed sources. Start with
   these, check each licence, and add more: Slakh2100 (multitrack with
   instrument stems), NSynth (single notes from many instruments), FSD50K
   (Freesound clips on the AudioSet ontology, per-clip licences), Freesound
   directly through its API (shekere, agogo, talking drum, congas, djembe,
   church organ, choir; free key, Daniel can create one), Wikimedia Commons,
   OpenMIC-2018 and Medley-solos-DB (evaluation of real mixes), drum datasets
   with per-hit labels (for kick, snare, hi-hat, toms and cymbals), and the
   dùndún recordings the Max Planck Institute for Empirical Aesthetics
   published for its 2021 talking-drum studies, if still available.
2. **Arranges church music.** Builds songs from parts the way church bands
   play: slow worship (pads, piano, voice), praise (full kit, bass, guitars,
   percussion, horns), a choir piece, preaching with a keys pad under it,
   offering with playback. Uses realistic levels, tempos, entrances and
   exits, so instruments start, stop and overlap as in a real service.
3. **Puts it in a church.** A PA (band-limiting, speaker response, some
   compression), the room (convolution with measured impulse responses of
   large reverberant spaces, churches above all, openly licensed, plus
   simulated rooms covering a range of reverb times and sizes), the phone
   (a phone microphone response and its automatic gain), and the people
   (congregation noise, clapping, and handling noise) at several
   signal-to-noise ratios.
4. **Writes the answer key:** for every frame, which entries are playing, at
   what level relative to the mix, so detection can be scored when an
   instrument is loud and when it is barely audible.

Keep the train, validation and test material separated by source recording,
not by clip, so no instrument recording is ever both learned from and tested
on. The test set is "Etí Church Bench": versioned, never trained on, and the
source of every published number.

## 4. Fix the rules (quick wins, measured)

- Split horns into brass (Brass instrument, Trumpet, Trombone, French horn)
  and saxophone and woodwind (Saxophone, Clarinet, Flute, "Wind instrument,
  woodwind instrument"); give saxophone and trumpet their own lines if the
  bench shows they can be told apart.
- Add every relevant class the model already knows to the right entry.
- Replace the single threshold with one per entry, chosen on the validation
  split, favouring precision (a false "the trumpet is playing" misleads a
  volunteer more than a missed one), with the engine tracker's start and stop
  thresholds tuned to match.
- Report before and after on Etí Church Bench.

## 5. Learn what rules cannot

Rules on YAMNet's labels cannot tell a hi-hat from a shaker, or a talking
drum from a tom. Combine three kinds of evidence:

1. **A trained head on YAMNet embeddings** (training/heads.py), multi-label,
   one output per entry, trained on the synthetic church with heavy
   augmentation. Calibrate its probabilities so a reported 80% means right
   about 80% of the time.
2. **Instrument physics from the signal itself**, written in packages/dsp
   with unit tests on synthetic signals with known answers, as CLAUDE.md
   requires: harmonic and percussive separation; pitch tracking and range
   (bass fundamentals, voice, horn ranges); attack and decay shape; spectral
   centroid, flatness and brightness over time; onset rate and periodicity.
   Examples: a kick is a low transient with a short pitched thump; a hi-hat
   and a shaker are bright noise bursts, the shaker sustained and periodic;
   a tom has a clear pitch that decays steadily; a **talking drum** has a
   struck onset whose pitch glides up or down after the strike, following
   speech-like tone contours, which no other church instrument does; a
   saxophone and a trumpet differ in harmonic balance and attack.
3. **The venue's own instruments.** Setup's line check already teaches Etí
   what each input sounds like in this room through this PA
   (BalanceTemplates). Use those fingerprints as per-venue enrolment: in
   that venue, recognising "their" saxophone becomes matching against a
   known sound, which is far more reliable than recognising saxophones in
   general. Fall back to the general model when there is no line check.

Fuse the three in packages/ml with a small, tested combiner, and report each
alone and fused on the bench. Ship each part only where it beats what it
replaces, per entry; for everything else, say why.

## 6. Depth that follows the evidence

Report the deepest level the confidence supports, per frame and smoothed:
"drums" when unsure, "kit" when surer, "hi-hat" when sure. Publish, per entry,
the level Etí reaches on the bench and the accuracy at that level.

## 7. Real churches, when Daniel can record

Write docs/recording-guide-instruments.md: how Daniel records, with consent,
his church's own instruments (each alone and in the full band, through the PA,
from where people sit), and how his XR18 multitrack gives the true answer for
every moment. Add a script that turns such a session into labelled bench
material. Every published figure is updated, and labelled "measured in a real
church", once these exist.

## 8. What to report back

- The pull request link.
- The accuracy table on Etí Church Bench: per entry and per family, before
  and after, at each depth, by signal-to-noise ratio and by how loud the
  instrument is in the mix.
- One sentence Daniel can use publicly, worded so it is exactly true, for
  example: "On a benchmark of N hours of simulated church audio, Etí
  identifies X of Y church instruments with at least Z% precision."
- What shipped, what did not and why, every data source with its licence,
  and what Daniel needs to record, sign up for (a free Freesound key) or
  allow (hosts such as zenodo.org and freesound.org).
