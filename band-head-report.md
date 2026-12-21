# Band instruments, head alone

Written by training/scripts/band_head.py; definitions are in its docstring.

## Ear: mn10

Taken (85 % precision on unseen selection clips through a church): acoustic-piano, cello, cymbals, drums, guitars, saxophone, trumpet, voices

### OpenMIC test, as recorded

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 59 | 88% | 95% | yes |
| Organ | 28 | n/a | 0% | no |
| Keys | 172 | 100% | 45% | no |
| Guitars | 90 | 99% | 99% | yes |
| Bass | 52 | n/a | 0% | no |
| Saxophone | 98 | 87% | 74% | yes |
| Trumpet | 121 | 87% | 70% | yes |
| Trombone | 92 | n/a | 0% | no |
| Horns | 195 | 99% | 74% | no |
| Flute | 49 | n/a | 0% | no |
| Clarinet | 38 | n/a | 0% | no |
| Woodwind | 82 | n/a | 0% | no |
| Violin | 73 | n/a | 0% | no |
| Cello | 48 | 93% | 56% | yes |
| Strings | 110 | 100% | 65% | no |
| Drums | 81 | 90% | 96% | yes |
| Cymbals | 84 | 100% | 39% | yes |
| Voices | 74 | 100% | 89% | yes |

### OpenMIC test, through a church

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 59 | 85% | 90% | yes |
| Organ | 28 | n/a | 0% | no |
| Keys | 172 | 100% | 47% | no |
| Guitars | 90 | 95% | 96% | yes |
| Bass | 52 | n/a | 0% | no |
| Saxophone | 98 | 83% | 44% | yes |
| Trumpet | 121 | 85% | 45% | yes |
| Trombone | 92 | n/a | 0% | no |
| Horns | 195 | 100% | 50% | no |
| Flute | 49 | n/a | 0% | no |
| Clarinet | 38 | n/a | 0% | no |
| Woodwind | 82 | n/a | 0% | no |
| Violin | 73 | n/a | 0% | no |
| Cello | 48 | 93% | 27% | yes |
| Strings | 110 | 100% | 34% | no |
| Drums | 81 | 87% | 95% | yes |
| Cymbals | 84 | 100% | 17% | yes |
| Voices | 74 | 100% | 72% | yes |

### IRMAS, as recorded

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 367 | 79% | 50% | yes |
| Organ | 91 | n/a | 0% | no |
| Keys | 445 | 84% | 44% | no |
| Guitars | 370 | 64% | 78% | yes |
| Bass | n/a | n/a | n/a | no |
| Saxophone | 167 | 51% | 96% | yes |
| Trumpet | 79 | 27% | 97% | yes |
| Trombone | n/a | n/a | n/a | no |
| Horns | 208 | 61% | 98% | no |
| Flute | 28 | n/a | 0% | no |
| Clarinet | 8 | n/a | 0% | no |
| Woodwind | 36 | n/a | 0% | no |
| Violin | 51 | n/a | 0% | no |
| Cello | 26 | 50% | 27% | yes |
| Strings | 55 | 93% | 24% | no |
| Drums | n/a | n/a | n/a | yes |
| Cymbals | n/a | n/a | n/a | yes |
| Voices | 229 | 99% | 90% | yes |

### IRMAS, through a church

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 367 | 66% | 40% | yes |
| Organ | 91 | n/a | 0% | no |
| Keys | 445 | 72% | 36% | no |
| Guitars | 370 | 56% | 77% | yes |
| Bass | n/a | n/a | n/a | no |
| Saxophone | 167 | 55% | 79% | yes |
| Trumpet | 79 | 24% | 65% | yes |
| Trombone | n/a | n/a | n/a | no |
| Horns | 208 | 64% | 85% | no |
| Flute | 28 | n/a | 0% | no |
| Clarinet | 8 | n/a | 0% | no |
| Woodwind | 36 | n/a | 0% | no |
| Violin | 51 | n/a | 0% | no |
| Cello | 26 | 3% | 4% | yes |
| Strings | 55 | 20% | 11% | no |
| Drums | n/a | n/a | n/a | yes |
| Cymbals | n/a | n/a | n/a | yes |
| Voices | 229 | 90% | 73% | yes |

## Ear: yamnet

Taken (85 % precision on unseen selection clips through a church): acoustic-piano, cello, cymbals, drums, guitars, trumpet, violin, voices

### OpenMIC test, as recorded

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 59 | 86% | 93% | yes |
| Organ | 28 | n/a | 0% | no |
| Keys | 172 | 100% | 47% | no |
| Guitars | 90 | 99% | 98% | yes |
| Bass | 52 | n/a | 0% | no |
| Saxophone | 98 | n/a | 0% | no |
| Trumpet | 121 | 81% | 71% | yes |
| Trombone | 92 | n/a | 0% | no |
| Horns | 195 | 100% | 61% | no |
| Flute | 49 | n/a | 0% | no |
| Clarinet | 38 | n/a | 0% | no |
| Woodwind | 82 | n/a | 0% | no |
| Violin | 73 | 94% | 67% | yes |
| Cello | 48 | 86% | 67% | yes |
| Strings | 110 | 99% | 76% | no |
| Drums | 81 | 88% | 95% | yes |
| Cymbals | 84 | 98% | 62% | yes |
| Voices | 74 | 99% | 93% | yes |

### OpenMIC test, through a church

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 59 | 89% | 83% | yes |
| Organ | 28 | n/a | 0% | no |
| Keys | 172 | 100% | 43% | no |
| Guitars | 90 | 96% | 81% | yes |
| Bass | 52 | n/a | 0% | no |
| Saxophone | 98 | n/a | 0% | no |
| Trumpet | 121 | 78% | 17% | yes |
| Trombone | 92 | n/a | 0% | no |
| Horns | 195 | 100% | 13% | no |
| Flute | 49 | n/a | 0% | no |
| Clarinet | 38 | n/a | 0% | no |
| Woodwind | 82 | n/a | 0% | no |
| Violin | 73 | 89% | 22% | yes |
| Cello | 48 | 100% | 25% | yes |
| Strings | 110 | 100% | 33% | no |
| Drums | 81 | 86% | 93% | yes |
| Cymbals | 84 | 100% | 25% | yes |
| Voices | 74 | 97% | 78% | yes |

### IRMAS, as recorded

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 367 | 81% | 65% | yes |
| Organ | 91 | n/a | 0% | no |
| Keys | 445 | 85% | 56% | no |
| Guitars | 370 | 67% | 72% | yes |
| Bass | n/a | n/a | n/a | no |
| Saxophone | 167 | n/a | 0% | no |
| Trumpet | 79 | 27% | 95% | yes |
| Trombone | n/a | n/a | n/a | no |
| Horns | 208 | 70% | 92% | no |
| Flute | 28 | n/a | 0% | no |
| Clarinet | 8 | n/a | 0% | no |
| Woodwind | 36 | n/a | 0% | no |
| Violin | 51 | 100% | 18% | yes |
| Cello | 26 | 34% | 38% | yes |
| Strings | 55 | 61% | 36% | no |
| Drums | n/a | n/a | n/a | yes |
| Cymbals | n/a | n/a | n/a | yes |
| Voices | 229 | 71% | 92% | yes |

### IRMAS, through a church

| Entry | Clips with it | Precision | Recall | Taken |
| --- | --- | --- | --- | --- |
| Piano | 367 | 70% | 31% | yes |
| Organ | 91 | n/a | 0% | no |
| Keys | 445 | 73% | 27% | no |
| Guitars | 370 | 58% | 52% | yes |
| Bass | n/a | n/a | n/a | no |
| Saxophone | 167 | n/a | 0% | no |
| Trumpet | 79 | 27% | 43% | yes |
| Trombone | n/a | n/a | n/a | no |
| Horns | 208 | 74% | 44% | no |
| Flute | 28 | n/a | 0% | no |
| Clarinet | 8 | n/a | 0% | no |
| Woodwind | 36 | n/a | 0% | no |
| Violin | 51 | 10% | 4% | yes |
| Cello | 26 | 3% | 8% | yes |
| Strings | 55 | 7% | 9% | no |
| Drums | n/a | n/a | n/a | yes |
| Cymbals | n/a | n/a | n/a | yes |
| Voices | 229 | 68% | 76% | yes |
