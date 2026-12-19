# The ear, heard through a church (19 Dec 2026)

What changed: the round 4 music head was trained on real recorded songs (OpenMIC-2018 train, CC BY 4.0)
passed through a simulated church sound path: the PA speaker's response, its limiter, a room, the
congregation's noise and a phone microphone (training/eti_training/church_path.py). The rooms are 180
measured impulse responses from ChurchIR (zenodo record 14901751, CC BY 4.0, one church in Cremona)
plus synthetic rooms. Run: GitHub Actions music-head run 50462391997, commit 722dd0b, results on the
music-head-results branch (commit 13da33e).

"Through a church" below means the test clips themselves passed through that path, with seeds kept
apart from training. "Shipped" is round 3, the reading phones ran before this.

## What the training chose, and what ships

The script chose the entries it decides on selection clips heard through a church. Some of those named
instruments that were not playing far too often on the second check (IRMAS testing part 1, heard
through a church): violin at 15 % precision, cello at 2 %, trumpet at 22 %, piano at 54 %. A phantom
violin in a church with no violin is worse than not naming it, so those entries were taken off by
hand and stay with round 3. The shipped `takes`:

- EfficientAT mn10 (the main ear): cymbals, horns, strings, voices, woodwind.
- YAMNet (phones without memory for the second ear): horns, strings, voices, woodwind.

The trained lists are kept in each file as `trainedTakes`.

## Measured: OpenMIC-2018 test, heard through a church (1255 clips), mn10

Per entry, so the figures for the shipped list are the "new" column for entries it takes and the
"shipped" column for the rest. Drums rise because a cymbal claim also claims drums, its parent.

| Entry | Shipped precision | Shipped recall | Now precision | Now recall |
| --- | --- | --- | --- | --- |
| Voices | 88 % | 20 % | 79 % | 100 % |
| Drums | 50 % | 1 % | 84 % | 98 % |
| Cymbals | n/a | 0 % | 87 % | 94 % |
| Horns | n/a | 0 % | 98 % | 100 % |
| Strings | 100 % | 2 % | 96 % | 100 % |
| Woodwind | n/a | 0 % | 84 % | 100 % |
| Keys | 99 % | 100 % | 99 % | 100 % |

As recorded (not through a church), voices went from 97 % precision and 43 % recall to 96 % and 99 %.

## What got worse, and what is not known

- Voices on IRMAS through a church: precision 79 % to 38 %, recall 32 % to 97 % (mn10). IRMAS labels
  only the instruments that lead each clip, so singing under a guitar solo counts as a false voice.
  How much of the drop is that is not measured: it needs someone to listen to the clips.
- Bass, guitars, organ and piano are still rarely heard through a church (round 3 and this head alike).
- The church path is simulated, and one real church's rooms are used. Not measured: a real PA in a
  real church. Recording known songs through the church PA from three or four seats would measure it.
