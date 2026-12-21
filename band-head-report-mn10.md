# Band instruments, head alone

Written by training/scripts/band_head.py; definitions are in its docstring.

## Ear: mn10

Taken (85 % precision on unseen selection clips through a church): acoustic-piano, cello, cymbals, drums, guitars, saxophone, trombone, trumpet, violin, voices

### OpenMIC test, as recorded

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 59 | 93% | 92% | yes |
| Organ | 28 | n/a | 0% | no |
| Keys | 172 | 100% | 35% | no |
| Guitars | 90 | 100% | 98% | yes |
| Bass | 52 | n/a | 0% | no |
| Saxophone | 98 | 86% | 73% | yes |
| Trumpet | 121 | 82% | 78% | yes |
| Trombone | 92 | 74% | 68% | yes |
| Horns | 195 | 99% | 78% | no |
| Flute | 49 | n/a | 0% | no |
| Clarinet | 38 | n/a | 0% | no |
| Woodwind | 82 | n/a | 0% | no |
| Violin | 73 | 96% | 74% | yes |
| Cello | 48 | 88% | 62% | yes |
| Strings | 110 | 100% | 71% | no |
| Drums | 81 | 91% | 89% | yes |
| Cymbals | 84 | 98% | 74% | yes |
| Voices | 74 | 100% | 78% | yes |

### OpenMIC test, through a church

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 59 | 88% | 71% | yes |
| Organ | 28 | n/a | 0% | no |
| Keys | 172 | 100% | 30% | no |
| Guitars | 90 | 96% | 72% | yes |
| Bass | 52 | n/a | 0% | no |
| Saxophone | 98 | 81% | 36% | yes |
| Trumpet | 121 | 78% | 43% | yes |
| Trombone | 92 | 77% | 22% | yes |
| Horns | 195 | 100% | 45% | no |
| Flute | 49 | n/a | 0% | no |
| Clarinet | 38 | n/a | 0% | no |
| Woodwind | 82 | n/a | 0% | no |
| Violin | 73 | 92% | 45% | yes |
| Cello | 48 | 78% | 15% | yes |
| Strings | 110 | 100% | 36% | no |
| Drums | 81 | 90% | 77% | yes |
| Cymbals | 84 | 97% | 36% | yes |
| Voices | 74 | 100% | 53% | yes |

### Solo recordings held out, through a church

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 35 | 82% | 26% | yes |
| Organ | 9 | n/a | 0% | no |
| Keys | 60 | 82% | 15% | no |
| Guitars | 47 | 79% | 32% | yes |
| Bass | 4 | n/a | 0% | no |
| Saxophone | 2 | 0% | 0% | yes |
| Trumpet | 3 | 0% | 0% | yes |
| Trombone | n/a | n/a | n/a | yes |
| Horns | 5 | 0% | 0% | no |
| Flute | 2 | n/a | 0% | no |
| Clarinet | 1 | n/a | 0% | no |
| Woodwind | 3 | n/a | 0% | no |
| Violin | 6 | 100% | 17% | yes |
| Cello | n/a | n/a | n/a | yes |
| Strings | 9 | 100% | 22% | no |
| Drums | 39 | 88% | 59% | yes |
| Cymbals | 14 | 100% | 29% | yes |
| Voices | 18 | 100% | 17% | yes |

### IRMAS, as recorded

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 367 | 97% | 25% | yes |
| Organ | 91 | n/a | 0% | no |
| Keys | 445 | 99% | 21% | no |
| Guitars | 370 | 77% | 72% | yes |
| Bass | n/a | n/a | n/a | no |
| Saxophone | 167 | 54% | 95% | yes |
| Trumpet | 79 | 27% | 96% | yes |
| Trombone | n/a | n/a | n/a | yes |
| Horns | 208 | 62% | 96% | no |
| Flute | 28 | n/a | 0% | no |
| Clarinet | 8 | n/a | 0% | no |
| Woodwind | 36 | n/a | 0% | no |
| Violin | 51 | 93% | 27% | yes |
| Cello | 26 | 50% | 12% | yes |
| Strings | 55 | 84% | 29% | no |
| Drums | n/a | n/a | n/a | yes |
| Cymbals | n/a | n/a | n/a | yes |
| Voices | 229 | 98% | 85% | yes |

### IRMAS, through a church

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 367 | 82% | 23% | yes |
| Organ | 91 | n/a | 0% | no |
| Keys | 445 | 85% | 20% | no |
| Guitars | 370 | 64% | 51% | yes |
| Bass | n/a | n/a | n/a | no |
| Saxophone | 167 | 64% | 63% | yes |
| Trumpet | 79 | 23% | 62% | yes |
| Trombone | n/a | n/a | n/a | yes |
| Horns | 208 | 70% | 81% | no |
| Flute | 28 | n/a | 0% | no |
| Clarinet | 8 | n/a | 0% | no |
| Woodwind | 36 | n/a | 0% | no |
| Violin | 51 | 24% | 8% | yes |
| Cello | 26 | 0% | 0% | yes |
| Strings | 55 | 30% | 15% | no |
| Drums | n/a | n/a | n/a | yes |
| Cymbals | n/a | n/a | n/a | yes |
| Voices | 229 | 85% | 59% | yes |
