# Instrument recognition: where it stands

Updated at the end of round 3 (PR 61). Every figure comes from the runs recorded in
docs/church-bench-results.md and docs/church-bench/rounds/.

## What runs in the app now

1. **Two ears.** YAMNet (16 kHz log-mel patches) still drives the moments and the round 2 rules.
   EfficientAT mn10_as (raw 32 kHz windows, MIT licensed) gives the embedding the round 3 head reads
   (docs/decisions/0003-efficientat-ear.md). Both see the same 0.96 s every 0.48 s.
2. **The round 3 head.** A small network (embedding plus the mean of the last four hops, 256 hidden
   units, 55 outputs, about 1 MB as float16) trained on Etí Church Bench, Platt-calibrated per entry on
   the validation split, with each entry's threshold the lowest that reached 85 % validation precision
   (90 % for voices, lead vocal, bass, guitars and drums). An entry is claimed only when its family is
   claimed too. `apps/web/public/models/church-head.json` and `.bin`; reader `readHeaded` in
   packages/ml/src/live-fusion.ts; format packages/ml/src/head-mlp.ts.
3. **The rules keep what the head does worse on real music.** On 1,500 real OpenMIC training clips (1,209 with a label Etí maps)
   that neither the bench nor the reported test uses, each entry goes to whichever reading is worth
   more (80 % precision first, then recall; at least 20 clips with the entry before the head takes
   over). Voices, bass and guitars with everything under them, piano, organ, violin, cello, accordion,
   trumpet, trombone, flute and clarinet stay with the round 2 rules; the drums, percussion, keys,
   strings, horns and woodwind families, viola, double bass and the hand percussion go to the head. Entries the head cannot claim also stay with the rules. The list is `rulesFor` in the head file.
4. **Per phone.** At start the worker times both ears together seven times on silence; if the median
   is 40 ms or more, or the phone reports under 4 GB of memory, a head trained the same way on YAMNet's
   embedding (`church-head-yamnet.json`) runs instead.
5. **Per venue.** Line-check templates ("Teach Etí your band") settle a family the recogniser left as
   "not sure" when the fitted balance puts a taught input of that family within 12 dB of the reference
   (packages/engine/src/venue-evidence.ts). It only answers "not sure", never changes a claim.
6. **The engine reads the entries.** The tracker, situation, balance groups and rows read the church
   instrument entries; the 13 interim groups are only an adapter for the knowledge bank's conditions.
7. **Physics.** The talking-drum pitch-glide check runs on the recogniser's audio when switched on
   (`physicsCutoff` in the head file). It is off: three approaches stayed under 13 % precision in full
   mixes (docs/church-bench-results.md, "Physics").
8. **Switch.** `localStorage["eti.recogniser"] = "round2"` restores the round 2 reading whole. Any
   file that fails to load falls back the same way.

## What is measured

- Etí Church Bench: 88.6 hours, 5,316 rendered church songs from open-licence recordings, split by
  sample library (train 61.7 h, validation 13.2 h, test 13.2 h). Shipped reading: 9 entries named
  (80 % precision, 50 correct hops, 50 % recall within 6 dB of the loudest part), against 1 before.
- Real music: OpenMIC-2018 test (1,221 clips) and IRMAS testing part 1 (807 clips), before, head and shipped.
- Nine iteration rounds, each with its tables and confusion.

## What is not done

- Fewer than 20 entries are named: 9 of 45 entries and parts with test material.
- Entries without test material: electronic kit, flugelhorn, plain hand drum (its recordings are used
  for the talking drum), and the parts cymbals, ride, dundun, gangan, guitar lead and rhythm, drawbar
  organ, alto sax, announcements. Crowd and gong have under 2 hours.
- Talking drum, choir, backing vocals and congregation are rendered from substitute recordings
  (hand drum with a pitch glide, layered lead vocals), so their bench numbers say little about real ones.
- Nothing has run on a phone or in a real church. Phone time and memory are field checks.

docs/later.md lists the next steps.
