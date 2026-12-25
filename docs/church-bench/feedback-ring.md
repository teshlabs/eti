# False feedback calls on real music, and the ring model

The feedback detector was tuned on simulated loops with synthetic sources. Played 400 real recordings
(OpenMIC test songs, five clips each, 5.6 hours) with no loop at all, it called ringing 83 times, in 60 of
them: about fifteen false red screens an hour.

A small model (28 numbers about one line of the spectrum, one hidden layer) now gives each call a second
opinion. It was trained on 1,172 simulated loops in seven kinds of hall and on real songs with no loop, and
its settings were chosen on rooms and songs held back from the fit
(training/scripts/train_ring.py, tools/replay/src/feedback-ring-data-cli.ts).

It never holds back a call on a pitch that is visibly climbing. Holding those back too cut more false calls
but lost rings and made warnings later, so it was not kept.

## Measured in the detector itself

| | Without | With |
| --- | --- | --- |
| Real songs with no loop, called ringing | 60 of 400 | 41 of 400 |
| Hall rooms neither saw: safe loops called | 15 of 280 | 9 of 280 |
| Hall rooms neither saw: rings caught | 164 of 166 | 164 of 166 |
| Hall rooms neither saw: median call after the ring is plain | 0.4 s | 0.4 s |

The six-room bench (tools/replay/src/feedback-bench-cli.ts, synthetic sources) is unchanged: 39 of 44
rings, 1 of 84 safe runs.

## What it does not do

- Warnings are not earlier. Nothing tried here moved the time of a call without adding false ones.
- About one song in ten still sets it off.
- Halls are simulated (exponential reverberant tails, no measured church loop).

Run the halls: `tsx src/feedback-halls-cli.ts run OUT.json --songs DIR --rooms 2`, then `report`.
Songs with no loop: `tsx src/feedback-songs-cli.ts DIR OUT.json` (add `--no-model` to compare).
