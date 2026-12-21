# Band head (round 6)

Round 6 is round 5 with a band head laid over piano, guitars and, on the mn10 ear, drums. Daniel asked on
20 Dec 2026 for keyboard, piano, guitar, bass guitar and the other main church instruments to be named
accurately and with high precision; his rule is that Etí may name more, but never more of what is not
there.

## What it was trained on

- OpenMIC-2018 train (CC BY 4.0), as recorded and through two draws of 180 measured church rooms
  (ChurchIR, CC BY 4.0), with every track id ending in 0 held out for validation.
- 3,796 FSD50K solo recordings (CC0 1,884, CC BY 1,912), as recorded and through a measured church:
  piano, organ, keyboard, guitars, bass guitar, drums, cymbals, singing, and sounds that are not the band
  (speech, crowds, clapping, applause, bells, gongs, shakers, harmonica, harp, mallets). Each clip's
  uploader and licence are in band-head-sources.json. Clips the in-app check uses, and every clip from
  their uploaders, were left out.
- IRMAS testing part 1 (CC BY-NC-SA 3.0) is measured only, never trained on or shipped.

The solo recordings were added after the first training named a piano at 0.99 on a solo flute, a solo
cello and a solo acoustic guitar (FSD50K clips whose uploaders describe them as exactly that).

## How the bars were chosen

In the app's own TypeScript path (tools/replay band-dump-cli.ts hears each clip once; band-tune-cli.ts
runs withMusic, the depth smoother, the room gate and the steady list offline), on 430 FSD50K solo
recordings: a singer, speech, piano, keyboard, organ, acoustic and electric guitar, bass guitar, trumpet,
brass, woodwind, strings, a drum kit, a crowd and clapping, each heard from a small speaker and through a
church, by a phone near the speakers and one at the back (1,720 hearings). Bars were chosen on one half so
that no family is shown where it is not playing more often than round 5 shows it, checked on the other
half, then the halves swapped. An entry is taken only when both halves chose it, at the higher bar.

## Solo recordings, all 1,720 hearings

| Ear | Reading | Instrument playing named | Something not playing named | Piano | Acoustic guitar | Electric guitar | Drum kit |
| --- | --- | --- | --- | --- | --- | --- | --- |
| mn10 | round 5 | 33% | 27% | 31% | 43% | 10% | 87% |
| mn10 | round 6 | 36% | 26% | 35% | 51% | 22% | 98% |
| YAMNet | round 5 | 37% | 26% | 31% | 43% | 10% | 98% |
| YAMNet | round 6 | 42% | 26% | 42% | 58% | 33% | 98% |

Guitars named where no guitar plays: 16 hearings with round 5, 12 (mn10) and 13 (YAMNet) with round 6.

## Band songs, head alone at the shipped bars (training/scripts/band_measure.py)

| Ear | Set | Piano precision | Piano recall | Guitars precision | Guitars recall |
| --- | --- | --- | --- | --- | --- |
| mn10 | OpenMIC test, as recorded | 98% | 76% | 100% | 96% |
| mn10 | OpenMIC test, through a church | 100% | 31% | 96% | 56% |
| mn10 | IRMAS, through a church | 100% | 7% | 80% | 30% |
| YAMNet | OpenMIC test, as recorded | 96% | 73% | 100% | 93% |
| YAMNet | OpenMIC test, through a church | 100% | 36% | 100% | 32% |
| YAMNet | IRMAS, through a church | 86% | 3% | 88% | 21% |

IRMAS labels name only the predominant instruments, so its precision is a lower bound. Drums on mn10:
89% precision, 83% recall on OpenMIC test through a church.

## What it does not do yet

- Bass guitar. Three ways were tried: the band head on songs (twice, with one and two church copies), the
  band head with solo recordings, and a rule on the low end itself (a held, pitched tone under 250 Hz,
  training/scripts/bass_dsp.py). None reached 80% precision on unseen songs through a church; the low-end
  rule was right about 6 times in 10. Through a phone speaker the bass fundamental is not reproduced at all.
- Organ, flute, clarinet, saxophone, trumpet and strings. Each was tried at every bar; each either named
  its family where it was not playing more often than round 5 does on the solo recordings, or was mostly
  wrong on band songs through a church (organ, trumpet, strings). Round 5's reading of them is unchanged.
- Relative level per instrument comes from "Teach Etí your band" (teach.ts), which already covers keys,
  bass, guitar and horns, not from this head.
