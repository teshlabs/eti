# Round 8 of the ear: more data, not shipped

The aim was to name the parts round 7 cannot: organ, clarinet, trombone, flute, talking drum and
orchestra, and to do better on saxophone, cello, trumpet, violin and pad.

161,590 rendered clips (OpenMIC, AudioSet, Slakh, solos, talking drum phrases, level scenes), about three
times the real audio of earlier rounds, 12,159 steps on EfficientAT mn10 (training/scripts/ear2.py).

On the same 5,085 OpenMIC test songs heard through a church, the ranking of clips (average precision) is
the same as the shipped ear within 0.01 to 0.05 for almost every part. Singing is slightly worse (0.94
against 0.97). Averaging the two ears gains 0.01 to 0.05. So the shipped ear is kept.

| Part | Shipped | Round 8 | Both |
| --- | --- | --- | --- |
| Organ | 0.55 | 0.56 | 0.57 |
| Clarinet | 0.43 | 0.46 | 0.46 |
| Flute | 0.65 | 0.63 | 0.65 |
| Trombone | 0.67 | 0.67 | 0.69 |
| Trumpet | 0.82 | 0.80 | 0.82 |
| Saxophone | 0.86 | 0.86 | 0.87 |
| Violin | 0.94 | 0.94 | 0.94 |
| Cello | 0.84 | 0.83 | 0.84 |
| Pad | 0.94 | 0.93 | 0.94 |

Orchestra could not be shown to work: OpenMIC never marks a clip as having no orchestra, held-out Slakh
line-ups gave 82% right against a bar of 85%, and AudioSet's labels are too sparse to judge it.
Talking drum has no honest test recordings: the openly licensed ones found are weakly labelled.

Data has stopped being the limit at this network size. The next things to try are a larger network
(the phone budget is the question), longer listening before naming (the app reads ten seconds; averaging
several readings has no labelled test material yet), and real talking drum and organ recordings from
churches, labelled by ear.
