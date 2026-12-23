# The retrained ear (round 7)

On 23 Dec 2026 Daniel played a worship medley (piano, a singer, a pad, light drums) to the app and it named
almost nothing. The same failure showed on ten worship recordings: a voice on 2 of the 8 with singing, keys
on none. The round 6 reader is a small head on a frozen ear with very strict bars; through a church it found
a piano in 31% of the real songs that had one (band-head.md).

Round 7 retrains the ear itself, EfficientAT mn10, the network the app already ran, on real songs as a
phone hears them, and reads ten seconds at a time instead of one.

## What it was trained on

- OpenMIC-2018 train songs (CC BY 4.0 labels), each heard as recorded, played from a phone speaker, or
  through a church (ChurchIR measured rooms, CC BY 4.0, a PA speaker, a limiter, a congregation and a phone
  microphone), drawn fresh every time.
- 1,450 solo recordings, CC0 and CC BY only (docs/data-sources/whole-ear-solos.json): FSD50K clips of one
  instrument or voice, and talking drum recordings from the Internet Archive. Each was mixed into a song
  or heard alone, so the ear learns parts no song set labels and that a flute alone is not a piano.
- Synthesised pads: held chords of detuned oscillators with a slow attack, a moving filter and reverb,
  labelled as a synth or pad.

Training: training/scripts/hear_all.py, 215 minutes on a GitHub runner, 5 passes over the songs.

## How the bars were set

Each instrument's score combines the ear's new output with its AudioSet output (their average in
log-odds). The bar is the lowest score at which the validation clips heard through a church reach 90% of
calls right with at least 10 right; validation songs are OpenMIC train songs whose track id ends in 0,
never trained on. An instrument is shown only when, on the OpenMIC test songs heard through a church
(never trained or tuned on), at least 85% of its calls are right. training/scripts/export_mixed_ear.py.

## Real songs it never heard (OpenMIC-2018 test, 5,085 clips)

Found = share of clips with the part in which it is named. Named when not = share of clips without it in
which it is still named. Right = share of its calls that are right.

| Part | Through a church: found / named when not / right | From a phone speaker | As recorded |
| --- | --- | --- | --- |
| Singing | 90% / 13% / 91% | 95% / 9% / 94% | 94% / 8% |
| Piano | 90% / 15% / 93% | 97% / 12% / 94% | 97% / 10% |
| Synth or pad | 77% / 13% / 93% | 89% / 12% / 94% | 96% / 11% |
| Guitar | 94% / 21% / 90% | 96% / 12% / 94% | 98% / 8% |
| Drums | 95% / 19% / 90% | 90% / 16% / 91% | 96% / 14% |
| Cymbals | 75% / 9% / 95% | 91% / 14% / 93% | 95% / 12% |
| Violin | 39% / 3% / 95% | 68% / 4% / 97% | 74% / 4% |
| Saxophone | 24% / 2% / 90% | 44% / 3% / 92% | 63% / 3% |

Real songs with the singer taken out (MUSDB18 previews, measuring only), through a church: singing found in
93% of clips with a singer, named in 17% of the clips without. These figures are for the ear's new output;
the shipped file combines both outputs.

## What it does not do yet

- Organ (66% of calls right through a church), trumpet (81%), flute, clarinet, trombone and cello do not
  reach 85% and are never named by this ear.
- Talking drum: only 13 openly licensed recordings could be trained on; on held-back recordings it is not
  found. It needs more recordings.
- Bass guitar: through a phone speaker or a church its notes barely reach the phone; it is not named. The
  low-end call (too much or too little bass in the room) covers what a volunteer needs from it.
- Guitar and drums are named in about a fifth of church clips that have none, and singing in about one in
  eight. Each call is still right 90% of the time on these songs, because most songs have them.

## The phone file

whole-ear.onnx keeps its weights at half precision and computes in full precision: 12.1 MB, scores within
0.0001 of the full file. 8-bit weights (6.5 MB) were measured and not used: through a church a pad was named
in 30% of clips without one, against 13%. One reading of ten seconds takes about 0.3 s on one core of a
cloud computer in the app's own runtime; the phone reads every two seconds on its own worker.
