# Band instruments, head alone

Written by training/scripts/band_head.py; definitions are in its docstring.

## Ear: yamnet

Taken (85 % precision on unseen selection clips through a church): acoustic-piano, cymbals, drums, guitars, trumpet, violin, voices, woodwind

### OpenMIC test, as recorded

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 59 | 96% | 73% | yes |
| Organ | 28 | n/a | 0% | no |
| Keys | 172 | 100% | 26% | no |
| Guitars | 90 | 100% | 93% | yes |
| Bass | 52 | n/a | 0% | no |
| Saxophone | 98 | n/a | 0% | no |
| Trumpet | 121 | 89% | 65% | yes |
| Trombone | 92 | n/a | 0% | no |
| Horns | 195 | 100% | 55% | no |
| Flute | 49 | n/a | 0% | no |
| Clarinet | 38 | n/a | 0% | no |
| Woodwind | 82 | 92% | 54% | yes |
| Violin | 73 | 94% | 84% | yes |
| Cello | 48 | n/a | 0% | no |
| Strings | 110 | 99% | 69% | no |
| Drums | 81 | 95% | 75% | yes |
| Cymbals | 84 | 93% | 82% | yes |
| Voices | 74 | 100% | 70% | yes |

### OpenMIC test, through a church

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 59 | 100% | 34% | yes |
| Organ | 28 | n/a | 0% | no |
| Keys | 172 | 100% | 12% | no |
| Guitars | 90 | 100% | 29% | yes |
| Bass | 52 | n/a | 0% | no |
| Saxophone | 98 | n/a | 0% | no |
| Trumpet | 121 | 76% | 18% | yes |
| Trombone | 92 | n/a | 0% | no |
| Horns | 195 | 100% | 14% | no |
| Flute | 49 | n/a | 0% | no |
| Clarinet | 38 | n/a | 0% | no |
| Woodwind | 82 | 91% | 26% | yes |
| Violin | 73 | 88% | 49% | yes |
| Cello | 48 | n/a | 0% | no |
| Strings | 110 | 100% | 40% | no |
| Drums | 81 | 94% | 42% | yes |
| Cymbals | 84 | 98% | 46% | yes |
| Voices | 74 | 100% | 32% | yes |

### Solo recordings held out, through a church

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 35 | 100% | 11% | yes |
| Organ | 9 | n/a | 0% | no |
| Keys | 60 | 100% | 7% | no |
| Guitars | 47 | 86% | 13% | yes |
| Bass | 4 | n/a | 0% | no |
| Saxophone | 2 | n/a | 0% | no |
| Trumpet | 3 | n/a | 0% | yes |
| Trombone | n/a | n/a | n/a | no |
| Horns | 5 | n/a | 0% | no |
| Flute | 2 | n/a | 0% | no |
| Clarinet | 1 | n/a | 0% | no |
| Woodwind | 3 | 0% | 0% | yes |
| Violin | 6 | 33% | 17% | yes |
| Cello | n/a | n/a | n/a | no |
| Strings | 9 | 33% | 11% | no |
| Drums | 39 | 86% | 31% | yes |
| Cymbals | 14 | 71% | 36% | yes |
| Voices | 18 | 33% | 6% | yes |

### IRMAS, as recorded

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 367 | 94% | 13% | yes |
| Organ | 91 | n/a | 0% | no |
| Keys | 445 | 96% | 11% | no |
| Guitars | 370 | 83% | 56% | yes |
| Bass | n/a | n/a | n/a | no |
| Saxophone | 167 | n/a | 0% | no |
| Trumpet | 79 | 27% | 90% | yes |
| Trombone | n/a | n/a | n/a | no |
| Horns | 208 | 71% | 90% | no |
| Flute | 28 | n/a | 0% | no |
| Clarinet | 8 | n/a | 0% | no |
| Woodwind | 36 | 6% | 78% | yes |
| Violin | 51 | 53% | 57% | yes |
| Cello | 26 | n/a | 0% | no |
| Strings | 55 | 53% | 53% | no |
| Drums | n/a | n/a | n/a | yes |
| Cymbals | n/a | n/a | n/a | yes |
| Voices | 229 | 83% | 86% | yes |

### IRMAS, through a church

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 367 | 92% | 3% | yes |
| Organ | 91 | n/a | 0% | no |
| Keys | 445 | 92% | 3% | no |
| Guitars | 370 | 88% | 18% | yes |
| Bass | n/a | n/a | n/a | no |
| Saxophone | 167 | n/a | 0% | no |
| Trumpet | 79 | 29% | 46% | yes |
| Trombone | n/a | n/a | n/a | no |
| Horns | 208 | 74% | 44% | no |
| Flute | 28 | n/a | 0% | no |
| Clarinet | 8 | n/a | 0% | no |
| Woodwind | 36 | 9% | 64% | yes |
| Violin | 51 | 9% | 14% | yes |
| Cello | 26 | n/a | 0% | no |
| Strings | 55 | 11% | 15% | no |
| Drums | n/a | n/a | n/a | yes |
| Cymbals | n/a | n/a | n/a | yes |
| Voices | 229 | 94% | 27% | yes |
