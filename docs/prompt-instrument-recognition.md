# Build prompt: hear every instrument, and prove it

Give this to Claude Code as its own session, separate from the redesign. This is
the one piece of work allowed to change packages/ml and the engine's instrument
tracking. Read CLAUDE.md, docs/plan.md, docs/v1.md, docs/engine-audit.md and
training/ first. Work through all of it without stopping between steps; one idea
per commit; open the pull request early; Daniel merges.

## Where it stands today

packages/ml/src/interim.ts reads instruments from YAMNet's 521 AudioSet class
scores with hand-written groups and one presence threshold (0.2) for every
group. Problems found:

1. **Saxophone and trumpet are not told apart.** Both sit in one "horns"
   group with Trombone, French horn and Brass instrument. Saxophone is a
   woodwind, not brass, and a volunteer needs to know which one is too loud.
2. **Instruments the model already knows are ignored.** YAMNet has classes
   for Flute, Clarinet, "Wind instrument, woodwind instrument", Harmonica,
   Accordion, Cello, Double bass, Harp, Drum machine, Drum roll, Timpani,
   Cowbell, Gong, Mallet percussion, Marimba, Steelpan, Clapping and more,
   none of which the code reads.
3. **One threshold for everything.** The model is far more confident about
   some classes than others, so a single 0.2 over-reports some instruments
   and misses others.
4. **Talking drum has no class in AudioSet.** The code honestly reports it as
   unknown. That stays honest until there is real evidence.
5. **Nothing measures accuracy in a church.** The model was trained on clean
   YouTube audio. Etí hears instruments through a PA, through a room, on a
   phone microphone, with a congregation. Accuracy under those conditions
   has never been measured.

## Step 1: measure before changing anything

Build an evaluation in training/ (Python) that runs exactly the ONNX model the
app ships (apps/web/public/models/yamnet.onnx, same log-mel front end as
packages/ml) and reports precision, recall and F1 per instrument group.

- **Data:** OpenMIC-2018 (20,000 ten-second clips, 20 instrument classes
  including saxophone, trumpet, trombone, clarinet, flute, violin, cello,
  drums, guitar, piano, organ, synthesizer and voice; CC BY 4.0, on Zenodo)
  as the main multi-instrument set, and Medley-solos-DB (solo clips of
  clarinet, flute, tenor saxophone, trumpet, violin and others) for clean
  single-instrument checks. Check each licence before use and record it.
- **Church conditions, simulated:** convolve with real room impulse responses
  of large reverberant rooms, including churches (for example the Aachen
  Impulse Response database's church measurement, and any openly licensed
  church responses you can verify), apply a PA-and-phone-microphone colour
  (band-limiting and a phone response), and add crowd and room noise at
  several signal-to-noise ratios. Report every group clean and in-room.
- Commit the numbers in docs/instrument-accuracy.md, with how each was made.
  Never commit the audio.
- If a dataset host is blocked, ask Daniel to allow it (zenodo.org is the
  likely one) and say exactly which host and why.

## Step 2: fix the groups and thresholds, then measure again

- Split horns into **brass** (Brass instrument, Trumpet, Trombone, French
  horn) and **saxophone and woodwind** (Saxophone, Clarinet, Flute, "Wind
  instrument, woodwind instrument"). If the evaluation shows saxophone can be
  told apart from the other woodwinds reliably in-room, give saxophone its
  own line; if not, say so and keep it grouped.
- Add the missing classes to the right groups: Cello and Double bass to the
  strings, Drum machine and Drum roll to the kit, Timpani, Cowbell, Gong and
  mallet percussion to percussion, Harmonica and Accordion as their own
  groups only if they survive evaluation.
- Replace the single 0.2 with a threshold per group, chosen on the in-room
  evaluation, favouring precision: telling a volunteer an instrument is
  playing when it is not is worse than staying quiet. Keep a separate held-out
  split for the final numbers.
- Everything downstream (engine instrument tracker, balance advice, Live)
  must keep working with the new list. Update the engine's tests, and make
  the screens read the instrument list from @eti/ml rather than a fixed list
  of thirteen.
- Re-run the replay eval (tools/replay): agreement and safety must not drop.
- Show before and after per group in docs/instrument-accuracy.md.

## Step 3: trained heads for what rules cannot do

The plan already expects small heads trained on YAMNet embeddings to replace
the hand-written rules (training/). Build the first one for instruments:

- Train on YAMNet embeddings of OpenMIC-2018 and Medley-solos-DB with the
  church-condition augmentation from step 1, multi-label, one output per
  group.
- Ship it only if it beats the tuned rules from step 2 on the in-room
  held-out set for every group it covers; otherwise keep the rules for that
  group and say why.
- Keep the on-device budgets in docs/plan.md section 11.

## Step 4: talking drum and Daniel's own recordings

- Talking drum (dùndún) cannot come from AudioSet. Research what is openly
  available (the Max Planck Institute for Empirical Aesthetics published
  dùndún recordings for its 2021 talking-drum studies; check whether they
  are still accessible and under what licence).
- Write docs/recording-guide-instruments.md: a short guide for Daniel to
  record, with consent, the instruments his church actually uses (talking
  drum, saxophone, trumpet, keys, bass, drums, choir), each alone and in the
  full band, through the PA, from where people sit. His XR18 multitrack gives
  the true answer for every moment, which makes these the most valuable
  labels Etí will ever have.
- Until a talking-drum detector passes the same in-room evaluation, keep
  reporting it as unknown.

## What to report back

The pull request link, the before and after accuracy table per instrument
group (clean and in-room), what shipped and what did not with the reason, and
exactly what Daniel needs to record or allow.
