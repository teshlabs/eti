# Music head: real-music check

Written by training/scripts/music_head.py. Definitions are in its docstring.

Church path: 1 copy of each training clip, 180 measured rooms. Shipped is what the app runs today (round 3, trained only on rendered church audio); New is round 3 with this head over the entries it takes.

## Ear: mn10

Entries this head decides (chosen on the selection clips heard through a church): none

### OpenMIC-2018 test, as recorded (1255 clips)

| Entry | Clips with it | Shipped: precision | Shipped: recall | Shipped: named where absent | New: precision | New: recall | New: named where absent |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Accordion | 31 | 67% | 6% | 1% | 67% | 6% | 1% |
| Bass | 52 | 100% | 2% | 0% | 100% | 2% | 0% |
| Cello | 48 | 100% | 6% | 0% | 100% | 6% | 0% |
| Clarinet | 38 | 33% | 3% | 1% | 33% | 3% | 1% |
| Cymbals | 84 | n/a | 0% | 0% | n/a | 0% | 0% |
| Drums | 81 | 91% | 64% | 15% | 91% | 64% | 15% |
| Flute | 49 | 100% | 12% | 0% | 100% | 12% | 0% |
| Guitars | 90 | 100% | 33% | 0% | 100% | 33% | 0% |
| Horns | 195 | 100% | 5% | 0% | 100% | 18% | 0% |
| Keys | 172 | 99% | 100% | 100% | 99% | 100% | 100% |
| Organ | 28 | 89% | 29% | 1% | 89% | 29% | 1% |
| Piano | 59 | 100% | 17% | 0% | 100% | 17% | 0% |
| Saxophone | 98 | 100% | 6% | 0% | 100% | 6% | 0% |
| Strings | 110 | 100% | 54% | 0% | 100% | 59% | 0% |
| Trombone | 92 | 100% | 10% | 0% | 100% | 10% | 0% |
| Trumpet | 121 | 86% | 5% | 1% | 86% | 5% | 1% |
| Violin | 73 | 100% | 18% | 0% | 100% | 18% | 0% |
| Voices | 74 | 97% | 43% | 2% | 97% | 43% | 2% |
| Woodwind | 82 | n/a | 0% | 0% | 88% | 9% | 5% |

Named (precision at least 80 %, at least 10 correct clips): shipped 7 (acoustic-piano, drums, guitars, keys, strings, violin, voices); new 8 (acoustic-piano, drums, guitars, horns, keys, strings, violin, voices).

### OpenMIC-2018 test, through a church (1255 clips)

| Entry | Clips with it | Shipped: precision | Shipped: recall | Shipped: named where absent | New: precision | New: recall | New: named where absent |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Accordion | 31 | n/a | 0% | 0% | n/a | 0% | 0% |
| Bass | 52 | n/a | 0% | 0% | n/a | 0% | 0% |
| Cello | 48 | n/a | 0% | 0% | n/a | 0% | 0% |
| Clarinet | 38 | n/a | 0% | 0% | n/a | 0% | 0% |
| Cymbals | 84 | n/a | 0% | 0% | n/a | 0% | 0% |
| Drums | 81 | n/a | 0% | 0% | n/a | 0% | 0% |
| Flute | 49 | n/a | 0% | 0% | n/a | 0% | 0% |
| Guitars | 90 | n/a | 0% | 0% | n/a | 0% | 0% |
| Horns | 195 | n/a | 0% | 0% | n/a | 0% | 0% |
| Keys | 172 | 99% | 100% | 100% | 99% | 100% | 100% |
| Organ | 28 | n/a | 0% | 0% | n/a | 0% | 0% |
| Piano | 59 | n/a | 0% | 0% | n/a | 0% | 0% |
| Saxophone | 98 | n/a | 0% | 0% | n/a | 0% | 0% |
| Strings | 110 | 100% | 1% | 0% | 100% | 1% | 0% |
| Trombone | 92 | n/a | 0% | 0% | n/a | 0% | 0% |
| Trumpet | 121 | n/a | 0% | 0% | n/a | 0% | 0% |
| Violin | 73 | n/a | 0% | 0% | n/a | 0% | 0% |
| Voices | 74 | 100% | 19% | 0% | 100% | 19% | 0% |
| Woodwind | 82 | n/a | 0% | 0% | n/a | 0% | 0% |

Named (precision at least 80 %, at least 10 correct clips): shipped 2 (keys, voices); new 2 (keys, voices).

### IRMAS testing part 1, as recorded (807 clips)

| Entry | Clips with it | Shipped: precision | Shipped: recall | Shipped: named where absent | New: precision | New: recall | New: named where absent |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Acoustic guitar | 145 | 88% | 40% | 1% | 88% | 40% | 1% |
| Cello | 26 | n/a | 0% | 0% | n/a | 0% | 0% |
| Clarinet | 8 | 100% | 12% | 0% | 100% | 12% | 0% |
| Electric guitar | 241 | n/a | 0% | 0% | n/a | 0% | 0% |
| Flute | 28 | n/a | 0% | 0% | n/a | 0% | 0% |
| Organ | 91 | 100% | 9% | 0% | 100% | 9% | 0% |
| Piano | 367 | 100% | 1% | 0% | 100% | 1% | 0% |
| Saxophone | 167 | 100% | 15% | 0% | 100% | 15% | 0% |
| Trumpet | 79 | 100% | 13% | 0% | 100% | 13% | 0% |
| Violin | 51 | n/a | 0% | 0% | n/a | 0% | 0% |
| Voices | 229 | 100% | 3% | 0% | 100% | 3% | 0% |

Named (precision at least 80 %, at least 10 correct clips): shipped 3 (acoustic-guitar, saxophone, trumpet); new 3 (acoustic-guitar, saxophone, trumpet).

### IRMAS testing part 1, through a church (807 clips)

| Entry | Clips with it | Shipped: precision | Shipped: recall | Shipped: named where absent | New: precision | New: recall | New: named where absent |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Acoustic guitar | 145 | n/a | 0% | 0% | n/a | 0% | 0% |
| Cello | 26 | n/a | 0% | 0% | n/a | 0% | 0% |
| Clarinet | 8 | n/a | 0% | 0% | n/a | 0% | 0% |
| Electric guitar | 241 | n/a | 0% | 0% | n/a | 0% | 0% |
| Flute | 28 | n/a | 0% | 0% | n/a | 0% | 0% |
| Organ | 91 | n/a | 0% | 0% | n/a | 0% | 0% |
| Piano | 367 | n/a | 0% | 0% | n/a | 0% | 0% |
| Saxophone | 167 | n/a | 0% | 0% | n/a | 0% | 0% |
| Trumpet | 79 | n/a | 0% | 0% | n/a | 0% | 0% |
| Violin | 51 | n/a | 0% | 0% | n/a | 0% | 0% |
| Voices | 229 | 71% | 28% | 4% | 71% | 28% | 4% |

Named (precision at least 80 %, at least 10 correct clips): shipped 0 (none); new 0 (none).

## Ear: yamnet

Entries this head decides (chosen on the selection clips heard through a church): none

### OpenMIC-2018 test, as recorded (1255 clips)

| Entry | Clips with it | Shipped: precision | Shipped: recall | Shipped: named where absent | New: precision | New: recall | New: named where absent |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Accordion | 31 | 67% | 6% | 1% | 67% | 6% | 1% |
| Bass | 52 | 100% | 2% | 0% | 100% | 2% | 0% |
| Cello | 48 | 83% | 10% | 1% | 83% | 10% | 1% |
| Clarinet | 38 | 33% | 3% | 1% | 33% | 3% | 1% |
| Cymbals | 84 | n/a | 0% | 0% | n/a | 0% | 0% |
| Drums | 81 | 88% | 93% | 29% | 88% | 93% | 29% |
| Flute | 49 | 100% | 12% | 0% | 100% | 12% | 0% |
| Guitars | 90 | 100% | 33% | 0% | 100% | 33% | 0% |
| Horns | 195 | 100% | 34% | 0% | 100% | 34% | 0% |
| Keys | 172 | 99% | 100% | 100% | 99% | 100% | 100% |
| Organ | 28 | 89% | 29% | 1% | 89% | 29% | 1% |
| Piano | 59 | 100% | 17% | 0% | 100% | 17% | 0% |
| Saxophone | 98 | 100% | 6% | 0% | 100% | 6% | 0% |
| Strings | 110 | 99% | 75% | 12% | 99% | 75% | 12% |
| Trombone | 92 | 100% | 10% | 0% | 100% | 10% | 0% |
| Trumpet | 121 | 86% | 5% | 1% | 86% | 5% | 1% |
| Violin | 73 | 100% | 47% | 0% | 100% | 47% | 0% |
| Voices | 74 | 97% | 43% | 2% | 97% | 43% | 2% |
| Woodwind | 82 | 87% | 16% | 11% | 87% | 16% | 11% |

Named (precision at least 80 %, at least 10 correct clips): shipped 9 (acoustic-piano, drums, guitars, horns, keys, strings, violin, voices, woodwind); new 9 (acoustic-piano, drums, guitars, horns, keys, strings, violin, voices, woodwind).

### OpenMIC-2018 test, through a church (1255 clips)

| Entry | Clips with it | Shipped: precision | Shipped: recall | Shipped: named where absent | New: precision | New: recall | New: named where absent |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Accordion | 31 | n/a | 0% | 0% | n/a | 0% | 0% |
| Bass | 52 | n/a | 0% | 0% | n/a | 0% | 0% |
| Cello | 48 | n/a | 0% | 0% | n/a | 0% | 0% |
| Clarinet | 38 | n/a | 0% | 0% | n/a | 0% | 0% |
| Cymbals | 84 | n/a | 0% | 0% | n/a | 0% | 0% |
| Drums | 81 | 91% | 12% | 3% | 91% | 12% | 3% |
| Flute | 49 | n/a | 0% | 0% | n/a | 0% | 0% |
| Guitars | 90 | n/a | 0% | 0% | n/a | 0% | 0% |
| Horns | 195 | 100% | 1% | 0% | 100% | 1% | 0% |
| Keys | 172 | 99% | 100% | 100% | 99% | 100% | 100% |
| Organ | 28 | n/a | 0% | 0% | n/a | 0% | 0% |
| Piano | 59 | n/a | 0% | 0% | n/a | 0% | 0% |
| Saxophone | 98 | n/a | 0% | 0% | n/a | 0% | 0% |
| Strings | 110 | 100% | 6% | 0% | 100% | 6% | 0% |
| Trombone | 92 | n/a | 0% | 0% | n/a | 0% | 0% |
| Trumpet | 121 | n/a | 0% | 0% | n/a | 0% | 0% |
| Violin | 73 | n/a | 0% | 0% | n/a | 0% | 0% |
| Voices | 74 | 100% | 19% | 0% | 100% | 19% | 0% |
| Woodwind | 82 | 100% | 1% | 0% | 100% | 1% | 0% |

Named (precision at least 80 %, at least 10 correct clips): shipped 3 (drums, keys, voices); new 3 (drums, keys, voices).

### IRMAS testing part 1, as recorded (807 clips)

| Entry | Clips with it | Shipped: precision | Shipped: recall | Shipped: named where absent | New: precision | New: recall | New: named where absent |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Acoustic guitar | 145 | 88% | 40% | 1% | 88% | 40% | 1% |
| Cello | 26 | 0% | 0% | 0% | 0% | 0% | 0% |
| Clarinet | 8 | 100% | 12% | 0% | 100% | 12% | 0% |
| Electric guitar | 241 | n/a | 0% | 0% | n/a | 0% | 0% |
| Flute | 28 | n/a | 0% | 0% | n/a | 0% | 0% |
| Organ | 91 | 100% | 9% | 0% | 100% | 9% | 0% |
| Piano | 367 | 100% | 1% | 0% | 100% | 1% | 0% |
| Saxophone | 167 | 100% | 15% | 0% | 100% | 15% | 0% |
| Trumpet | 79 | 100% | 13% | 0% | 100% | 13% | 0% |
| Violin | 51 | 33% | 2% | 0% | 33% | 2% | 0% |
| Voices | 229 | 100% | 3% | 0% | 100% | 3% | 0% |

Named (precision at least 80 %, at least 10 correct clips): shipped 3 (acoustic-guitar, saxophone, trumpet); new 3 (acoustic-guitar, saxophone, trumpet).

### IRMAS testing part 1, through a church (807 clips)

| Entry | Clips with it | Shipped: precision | Shipped: recall | Shipped: named where absent | New: precision | New: recall | New: named where absent |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Acoustic guitar | 145 | n/a | 0% | 0% | n/a | 0% | 0% |
| Cello | 26 | 0% | 0% | 0% | 0% | 0% | 0% |
| Clarinet | 8 | n/a | 0% | 0% | n/a | 0% | 0% |
| Electric guitar | 241 | n/a | 0% | 0% | n/a | 0% | 0% |
| Flute | 28 | n/a | 0% | 0% | n/a | 0% | 0% |
| Organ | 91 | n/a | 0% | 0% | n/a | 0% | 0% |
| Piano | 367 | n/a | 0% | 0% | n/a | 0% | 0% |
| Saxophone | 167 | n/a | 0% | 0% | n/a | 0% | 0% |
| Trumpet | 79 | n/a | 0% | 0% | n/a | 0% | 0% |
| Violin | 51 | 0% | 0% | 0% | 0% | 0% | 0% |
| Voices | 229 | 71% | 28% | 4% | 71% | 28% | 4% |

Named (precision at least 80 %, at least 10 correct clips): shipped 0 (none); new 0 (none).
