# Hear everything: the ear retrained on real songs

Trained 215.0 minutes, 4629 steps.

Found = found when playing. Named when not = share of clips without it that still name it.
Ranking is average precision (1.00 is perfect): how well the scores separate clips with the instrument from clips without it, at any bar.

### OpenMIC-2018 test (real songs, never trained or tuned on)

| Instrument | Heard | Before: found / named when not | After: found / named when not | After: right when named | Ranking before / after |
| --- | --- | --- | --- | --- | --- |
| accordion | as recorded | 36% / 3% | does not pass | - (115 playing) | 0.67 / 0.68 |
| accordion | phone speaker | 33% / 2% | does not pass | - (115 playing) | 0.58 / 0.58 |
| accordion | church | 10% / 0% | does not pass | - (115 playing) | 0.48 / 0.46 |
| banjo | as recorded | 36% / 4% | 40% / 3% | 86% (140 playing) | 0.74 / 0.77 |
| banjo | phone speaker | 42% / 6% | 37% / 4% | 81% (140 playing) | 0.71 / 0.73 |
| banjo | church | 6% / 2% | 3% / 0% | 80% (140 playing) | 0.55 / 0.61 |
| bass guitar | as recorded | 28% / 2% | 46% / 3% | 86% (134 playing) | 0.72 / 0.81 |
| bass guitar | phone speaker | 3% / 0% | 10% / 0% | 93% (134 playing) | 0.55 / 0.68 |
| bass guitar | church | 2% / 0% | 10% / 0% | 100% (134 playing) | 0.56 / 0.67 |
| cello | as recorded | 38% / 3% | 68% / 8% | 87% (226 playing) | 0.87 / 0.90 |
| cello | phone speaker | 7% / 0% | 46% / 4% | 92% (226 playing) | 0.86 / 0.86 |
| cello | church | 8% / 0% | 35% / 3% | 91% (226 playing) | 0.82 / 0.84 |
| clarinet | as recorded | does not pass | does not pass | - (137 playing) | 0.45 / 0.52 |
| clarinet | phone speaker | does not pass | does not pass | - (137 playing) | 0.43 / 0.52 |
| clarinet | church | does not pass | does not pass | - (137 playing) | 0.39 / 0.42 |
| cymbals | as recorded | 78% / 9% | 99% / 22% | 91% (297 playing) | 0.96 / 0.98 |
| cymbals | phone speaker | 50% / 8% | 99% / 24% | 90% (297 playing) | 0.92 / 0.98 |
| cymbals | church | 31% / 4% | 96% / 26% | 89% (297 playing) | 0.92 / 0.97 |
| drums | as recorded | 92% / 14% | 98% / 25% | 88% (278 playing) | 0.97 / 0.97 |
| drums | phone speaker | 83% / 12% | 97% / 30% | 86% (278 playing) | 0.95 / 0.97 |
| drums | church | 84% / 20% | 98% / 36% | 84% (278 playing) | 0.94 / 0.96 |
| flute | as recorded | 28% / 4% | 45% / 5% | 81% (175 playing) | 0.69 / 0.72 |
| flute | phone speaker | 30% / 7% | 35% / 6% | 74% (175 playing) | 0.62 / 0.66 |
| flute | church | 22% / 4% | 34% / 5% | 74% (175 playing) | 0.58 / 0.64 |
| guitar | as recorded | 99% / 15% | 100% / 37% | 84% (286 playing) | 0.99 / 0.99 |
| guitar | phone speaker | 98% / 20% | 100% / 41% | 82% (286 playing) | 0.99 / 0.99 |
| guitar | church | 95% / 29% | 100% / 57% | 77% (286 playing) | 0.98 / 0.97 |
| mallets | as recorded | 42% / 1% | 61% / 8% | 85% (211 playing) | 0.90 / 0.89 |
| mallets | phone speaker | 41% / 1% | 55% / 6% | 87% (211 playing) | 0.88 / 0.88 |
| mallets | church | 25% / 2% | 41% / 6% | 84% (211 playing) | 0.81 / 0.80 |
| mandolin | as recorded | 32% / 3% | 39% / 6% | 74% (193 playing) | 0.69 / 0.69 |
| mandolin | phone speaker | 13% / 2% | 33% / 7% | 68% (193 playing) | 0.65 / 0.65 |
| mandolin | church | 4% / 0% | 12% / 3% | 62% (193 playing) | 0.52 / 0.52 |
| organ | as recorded | 23% / 3% | 45% / 8% | 68% (121 playing) | 0.68 / 0.62 |
| organ | phone speaker | 20% / 2% | 35% / 6% | 71% (121 playing) | 0.66 / 0.61 |
| organ | church | 26% / 6% | 30% / 10% | 53% (121 playing) | 0.56 / 0.50 |
| piano | as recorded | 97% / 8% | 98% / 12% | 95% (285 playing) | 0.99 / 0.99 |
| piano | phone speaker | 94% / 12% | 98% / 13% | 94% (285 playing) | 0.99 / 0.99 |
| piano | church | 82% / 13% | 95% / 20% | 91% (285 playing) | 0.97 / 0.98 |
| saxophone | as recorded | 73% / 12% | 75% / 6% | 92% (305 playing) | 0.90 / 0.94 |
| saxophone | phone speaker | 61% / 11% | 60% / 4% | 93% (305 playing) | 0.87 / 0.91 |
| saxophone | church | 48% / 9% | 49% / 6% | 89% (305 playing) | 0.82 / 0.86 |
| synth or pad | as recorded | 93% / 9% | 95% / 40% | 85% (268 playing) | 0.99 / 0.97 |
| synth or pad | phone speaker | 76% / 10% | 92% / 49% | 82% (268 playing) | 0.97 / 0.93 |
| synth or pad | church | 44% / 5% | 92% / 58% | 79% (268 playing) | 0.93 / 0.92 |
| trombone | as recorded | 16% / 0% | 57% / 6% | 81% (228 playing) | 0.77 / 0.79 |
| trombone | phone speaker | 8% / 1% | 40% / 5% | 78% (228 playing) | 0.65 / 0.71 |
| trombone | church | 1% / 0% | 22% / 3% | 80% (228 playing) | 0.62 / 0.70 |
| trumpet | as recorded | 57% / 7% | 80% / 10% | 84% (318 playing) | 0.83 / 0.89 |
| trumpet | phone speaker | 61% / 12% | 74% / 14% | 78% (318 playing) | 0.76 / 0.83 |
| trumpet | church | 40% / 6% | 69% / 16% | 75% (318 playing) | 0.77 / 0.81 |
| ukulele | as recorded | does not pass | does not pass | - (182 playing) | 0.81 / 0.79 |
| ukulele | phone speaker | does not pass | does not pass | - (182 playing) | 0.75 / 0.76 |
| ukulele | church | does not pass | does not pass | - (182 playing) | 0.67 / 0.68 |
| violin | as recorded | 87% / 10% | 89% / 13% | 92% (394 playing) | 0.97 / 0.97 |
| violin | phone speaker | 88% / 13% | 83% / 10% | 93% (394 playing) | 0.96 / 0.95 |
| violin | church | 58% / 8% | 75% / 18% | 88% (394 playing) | 0.92 / 0.91 |
| singing | as recorded | 97% / 12% | 98% / 13% | 92% (224 playing) | 0.98 / 0.99 |
| singing | phone speaker | 97% / 20% | 98% / 17% | 89% (224 playing) | 0.97 / 0.98 |
| singing | church | 94% / 21% | 97% / 31% | 82% (224 playing) | 0.96 / 0.97 |

### MUSDB18 previews (real songs, as mixed and with the singer, drums or bass taken out of the stems)

| Instrument | Heard | Before: found / named when not | After: found / named when not | After: right when named | Ranking before / after |
| --- | --- | --- | --- | --- | --- |
| bass guitar | as recorded | 0% / 0% | 0% / 0% | 100% (429 playing) | 0.88 / 0.81 |
| bass guitar | phone speaker | 0% / 0% | 0% / 0% | 0% (429 playing) | 0.81 / 0.79 |
| bass guitar | church | 0% / 0% | 0% / 0% | 0% (429 playing) | 0.85 / 0.82 |
| drums | as recorded | 37% / 0% | 80% / 12% | 95% (432 playing) | 0.97 / 0.97 |
| drums | phone speaker | 17% / 0% | 42% / 4% | 97% (432 playing) | 0.94 / 0.93 |
| drums | church | 18% / 4% | 63% / 28% | 87% (432 playing) | 0.89 / 0.89 |
| singing | as recorded | 89% / 4% | 90% / 2% | 99% (432 playing) | 0.99 / 0.99 |
| singing | phone speaker | 87% / 14% | 90% / 7% | 98% (432 playing) | 0.98 / 0.99 |
| singing | church | 92% / 27% | 93% / 17% | 94% (432 playing) | 0.98 / 0.99 |

### Held-back solo recordings and pads added to real test songs (talking drum and pads have no labelled song set)

| Instrument | Heard | Before: found / named when not | After: found / named when not | After: right when named | Ranking before / after |
| --- | --- | --- | --- | --- | --- |
| accordion | as recorded | 41% / 0% | does not pass | - (22 playing) | 0.84 / 0.83 |
| accordion | phone speaker | 41% / 0% | does not pass | - (22 playing) | 0.88 / 0.84 |
| accordion | church | 9% / 0% | does not pass | - (22 playing) | 0.67 / 0.70 |
| banjo | as recorded | 12% / 0% | 12% / 0% | 100% (8 playing) | 0.42 / 0.55 |
| banjo | phone speaker | 0% / 3% | 0% / 7% | 0% (8 playing) | 0.39 / 0.40 |
| banjo | church | 0% / 0% | 0% / 0% | 0% (8 playing) | 0.29 / 0.38 |
| bass guitar | as recorded | 4% / 0% | 14% / 4% | 75% (22 playing) | 0.56 / 0.62 |
| bass guitar | phone speaker | 0% / 0% | 4% / 0% | 100% (22 playing) | 0.58 / 0.63 |
| bass guitar | church | 0% / 0% | 4% / 0% | 100% (22 playing) | 0.58 / 0.66 |
| cello | as recorded | 12% / 5% | 29% / 14% | 70% (24 playing) | 0.68 / 0.76 |
| cello | phone speaker | 4% / 0% | 25% / 5% | 86% (24 playing) | 0.74 / 0.79 |
| cello | church | 0% / 0% | 29% / 14% | 70% (24 playing) | 0.67 / 0.72 |
| clarinet | as recorded | does not pass | does not pass | - (10 playing) | 0.63 / 0.59 |
| clarinet | phone speaker | does not pass | does not pass | - (10 playing) | 0.46 / 0.43 |
| clarinet | church | does not pass | does not pass | - (10 playing) | 0.52 / 0.53 |
| cymbals | as recorded | 61% / 0% | 97% / 11% | 97% (31 playing) | 0.99 / 0.99 |
| cymbals | phone speaker | 36% / 0% | 97% / 22% | 94% (31 playing) | 0.98 / 0.99 |
| cymbals | church | 36% / 0% | 100% / 33% | 91% (31 playing) | 0.96 / 0.98 |
| drums | as recorded | 79% / 8% | 97% / 25% | 92% (34 playing) | 0.98 / 0.99 |
| drums | phone speaker | 74% / 17% | 97% / 25% | 92% (34 playing) | 0.96 / 0.96 |
| drums | church | 65% / 8% | 94% / 50% | 84% (34 playing) | 0.96 / 0.95 |
| flute | as recorded | 15% / 0% | 26% / 0% | 100% (27 playing) | 0.75 / 0.80 |
| flute | phone speaker | 18% / 9% | 30% / 6% | 80% (27 playing) | 0.69 / 0.72 |
| flute | church | 11% / 0% | 18% / 0% | 100% (27 playing) | 0.66 / 0.82 |
| guitar | as recorded | 89% / 12% | 95% / 50% | 95% (84 playing) | 0.99 / 0.99 |
| guitar | phone speaker | 84% / 25% | 96% / 75% | 93% (84 playing) | 0.98 / 0.98 |
| guitar | church | 87% / 50% | 100% / 100% | 91% (84 playing) | 0.98 / 0.97 |
| mallets | as recorded | 25% / 0% | 62% / 5% | 95% (32 playing) | 0.91 / 0.91 |
| mallets | phone speaker | 34% / 0% | 66% / 16% | 88% (32 playing) | 0.89 / 0.91 |
| mallets | church | 9% / 0% | 28% / 10% | 82% (32 playing) | 0.81 / 0.81 |
| mandolin | as recorded | 9% / 6% | 9% / 3% | 50% (11 playing) | 0.48 / 0.54 |
| mandolin | phone speaker | 0% / 3% | 0% / 6% | 0% (11 playing) | 0.50 / 0.52 |
| mandolin | church | 0% / 0% | 9% / 0% | 100% (11 playing) | 0.40 / 0.41 |
| organ | as recorded | 15% / 7% | 40% / 11% | 73% (20 playing) | 0.64 / 0.68 |
| organ | phone speaker | 15% / 0% | 35% / 11% | 70% (20 playing) | 0.67 / 0.65 |
| organ | church | 30% / 7% | 35% / 11% | 70% (20 playing) | 0.62 / 0.64 |
| piano | as recorded | 67% / 11% | 78% / 11% | 97% (36 playing) | 0.95 / 0.97 |
| piano | phone speaker | 53% / 11% | 75% / 11% | 96% (36 playing) | 0.95 / 0.96 |
| piano | church | 53% / 11% | 78% / 22% | 93% (36 playing) | 0.97 / 0.96 |
| saxophone | as recorded | 84% / 12% | 68% / 6% | 87% (19 playing) | 0.92 / 0.91 |
| saxophone | phone speaker | 74% / 12% | 47% / 3% | 90% (19 playing) | 0.83 / 0.84 |
| saxophone | church | 42% / 18% | 42% / 12% | 67% (19 playing) | 0.57 / 0.66 |
| synth or pad | as recorded | 56% / 20% | 96% / 60% | 94% (103 playing) | 0.97 / 0.98 |
| synth or pad | phone speaker | 53% / 20% | 96% / 80% | 92% (103 playing) | 0.97 / 0.98 |
| synth or pad | church | 36% / 10% | 95% / 90% | 92% (103 playing) | 0.96 / 0.97 |
| trombone | as recorded | 9% / 0% | 46% / 0% | 100% (22 playing) | 0.84 / 0.90 |
| trombone | phone speaker | 9% / 0% | 32% / 0% | 100% (22 playing) | 0.78 / 0.82 |
| trombone | church | 0% / 0% | 14% / 0% | 100% (22 playing) | 0.60 / 0.79 |
| trumpet | as recorded | 45% / 5% | 63% / 20% | 75% (38 playing) | 0.81 / 0.86 |
| trumpet | phone speaker | 47% / 5% | 60% / 15% | 79% (38 playing) | 0.81 / 0.83 |
| trumpet | church | 29% / 2% | 58% / 15% | 79% (38 playing) | 0.78 / 0.80 |
| ukulele | as recorded | does not pass | does not pass | - (12 playing) | 0.68 / 0.77 |
| ukulele | phone speaker | does not pass | does not pass | - (12 playing) | 0.63 / 0.68 |
| ukulele | church | does not pass | does not pass | - (12 playing) | 0.65 / 0.54 |
| violin | as recorded | 58% / 11% | 78% / 6% | 97% (36 playing) | 0.93 / 0.94 |
| violin | phone speaker | 61% / 11% | 69% / 11% | 93% (36 playing) | 0.92 / 0.92 |
| violin | church | 44% / 11% | 61% / 17% | 88% (36 playing) | 0.92 / 0.91 |
| singing | as recorded | 80% / 8% | 90% / 23% | 90% (30 playing) | 0.97 / 0.98 |
| singing | phone speaker | 83% / 15% | 90% / 23% | 90% (30 playing) | 0.96 / 0.96 |
| singing | church | 80% / 46% | 90% / 62% | 77% (30 playing) | 0.90 / 0.94 |
| talking drum | as recorded | does not pass | does not pass | - (8 playing) | 0.01 / 0.09 |
| talking drum | phone speaker | does not pass | does not pass | - (8 playing) | 0.01 / 0.11 |
| talking drum | church | does not pass | does not pass | - (8 playing) | 0.01 / 0.03 |

### Held-back solo recordings heard alone (named when not = another instrument called this one)

| Instrument | Heard | Before: found / named when not | After: found / named when not | After: right when named | Ranking before / after |
| --- | --- | --- | --- | --- | --- |
| accordion | as recorded | 43% / 0% | does not pass | - (7 playing) | 0.71 / 0.51 |
| accordion | phone speaker | 29% / 0% | does not pass | - (7 playing) | 0.47 / 0.57 |
| accordion | church | 14% / 0% | does not pass | - (7 playing) | 0.27 / 0.30 |
| bass guitar | as recorded | 44% / 1% | 31% / 0% | 71% (16 playing) | 0.62 / 0.68 |
| bass guitar | phone speaker | 12% / 0% | 6% / 0% | 100% (16 playing) | 0.56 / 0.49 |
| bass guitar | church | 0% / 0% | 25% / 0% | 100% (16 playing) | 0.58 / 0.70 |
| cello | as recorded | 10% / 0% | 10% / 0% | 100% (10 playing) | 1.00 / 0.86 |
| cello | phone speaker | 0% / 0% | 0% / 0% | 0% (10 playing) | 0.38 / 0.24 |
| cello | church | 0% / 0% | 0% / 0% | 0% (10 playing) | 0.06 / 0.10 |
| clarinet | as recorded | does not pass | does not pass | - (1 playing) | 0.50 / 0.50 |
| clarinet | phone speaker | does not pass | does not pass | - (1 playing) | 1.00 / 1.00 |
| clarinet | church | does not pass | does not pass | - (1 playing) | 0.17 / 0.04 |
| cymbals | as recorded | 80% / 1% | 40% / 2% | 18% (5 playing) | 0.71 / 0.15 |
| cymbals | phone speaker | 100% / 4% | 60% / 6% | 10% (5 playing) | 0.66 / 0.38 |
| cymbals | church | 100% / 5% | 100% / 6% | 17% (5 playing) | 0.73 / 0.46 |
| drums | as recorded | 100% / 4% | 100% / 5% | 47% (15 playing) | 1.00 / 0.96 |
| drums | phone speaker | 100% / 6% | 100% / 8% | 35% (15 playing) | 1.00 / 0.94 |
| drums | church | 93% / 5% | 100% / 8% | 33% (15 playing) | 0.88 / 0.86 |
| flute | as recorded | 7% / 0% | 7% / 0% | 100% (14 playing) | 0.74 / 0.47 |
| flute | phone speaker | 7% / 0% | 7% / 0% | 100% (14 playing) | 0.63 / 0.43 |
| flute | church | 21% / 0% | 21% / 0% | 60% (14 playing) | 0.49 / 0.30 |
| guitar | as recorded | 92% / 7% | 83% / 9% | 63% (65 playing) | 0.89 / 0.82 |
| guitar | phone speaker | 92% / 13% | 88% / 14% | 53% (65 playing) | 0.79 / 0.79 |
| guitar | church | 88% / 16% | 86% / 16% | 49% (65 playing) | 0.74 / 0.72 |
| mallets | as recorded | 38% / 0% | 92% / 1% | 80% (13 playing) | 0.61 / 0.94 |
| mallets | phone speaker | 54% / 1% | 92% / 2% | 60% (13 playing) | 0.65 / 0.71 |
| mallets | church | 38% / 1% | 62% / 2% | 57% (13 playing) | 0.62 / 0.61 |
| organ | as recorded | 0% / 0% | 0% / 0% | 0% (7 playing) | 0.41 / 0.27 |
| organ | phone speaker | 14% / 0% | 0% / 0% | 0% (7 playing) | 0.41 / 0.25 |
| organ | church | 14% / 0% | 14% / 0% | 50% (7 playing) | 0.21 / 0.20 |
| piano | as recorded | 59% / 5% | 29% / 1% | 50% (17 playing) | 0.52 / 0.38 |
| piano | phone speaker | 59% / 4% | 35% / 2% | 38% (17 playing) | 0.51 / 0.41 |
| piano | church | 53% / 4% | 47% / 4% | 31% (17 playing) | 0.49 / 0.40 |
| saxophone | as recorded | 75% / 0% | 0% / 0% | 0% (4 playing) | 0.79 / 0.52 |
| saxophone | phone speaker | 75% / 1% | 0% / 0% | 0% (4 playing) | 0.70 / 0.24 |
| saxophone | church | 50% / 2% | 25% / 0% | 100% (4 playing) | 0.38 / 0.38 |
| synth or pad | as recorded | 98% / 9% | 100% / 9% | 72% (80 playing) | 0.89 / 0.99 |
| synth or pad | phone speaker | 91% / 12% | 100% / 10% | 71% (80 playing) | 0.92 / 0.98 |
| synth or pad | church | 65% / 7% | 100% / 13% | 66% (80 playing) | 0.71 / 0.98 |
| trombone | as recorded | 0% / 0% | 0% / 0% | 0% (2 playing) | 0.45 / 0.61 |
| trombone | phone speaker | 0% / 0% | 0% / 0% | 0% (2 playing) | 0.42 / 0.60 |
| trombone | church | 0% / 0% | 0% / 0% | 0% (2 playing) | 0.12 / 0.08 |
| trumpet | as recorded | 94% / 2% | 62% / 1% | 77% (16 playing) | 0.96 / 0.71 |
| trumpet | phone speaker | 100% / 4% | 88% / 1% | 78% (16 playing) | 0.95 / 0.80 |
| trumpet | church | 94% / 0% | 62% / 0% | 83% (16 playing) | 0.94 / 0.77 |
| violin | as recorded | 17% / 0% | 0% / 0% | 0% (6 playing) | 0.29 / 0.12 |
| violin | phone speaker | 17% / 1% | 17% / 0% | 33% (6 playing) | 0.23 / 0.14 |
| violin | church | 17% / 1% | 17% / 1% | 25% (6 playing) | 0.20 / 0.12 |
| singing | as recorded | 71% / 2% | 79% / 3% | 50% (14 playing) | 0.69 / 0.71 |
| singing | phone speaker | 79% / 4% | 79% / 2% | 52% (14 playing) | 0.64 / 0.67 |
| singing | church | 86% / 6% | 79% / 6% | 31% (14 playing) | 0.64 / 0.61 |
| talking drum | as recorded | does not pass | does not pass | - (8 playing) | 0.01 / 0.76 |
| talking drum | phone speaker | does not pass | does not pass | - (8 playing) | 0.01 / 0.72 |
| talking drum | church | does not pass | does not pass | - (8 playing) | 0.01 / 0.37 |

### IRMAS test (real recordings; only the leading instruments are labelled, so named when not is an upper bound)

| Instrument | Heard | Before: found / named when not | After: found / named when not | After: right when named | Ranking before / after |
| --- | --- | --- | --- | --- | --- |
| cello | as recorded | 6% / 0% | 51% / 1% | 74% (51 playing) | 0.43 / 0.62 |
| cello | church | 2% / 0% | 12% / 3% | 12% (51 playing) | 0.06 / 0.10 |
| clarinet | as recorded | does not pass | does not pass | - (13 playing) | 0.16 / 0.06 |
| clarinet | church | does not pass | does not pass | - (13 playing) | 0.01 / 0.01 |
| flute | as recorded | 40% / 0% | 69% / 1% | 76% (55 playing) | 0.87 / 0.79 |
| flute | church | 36% / 2% | 42% / 4% | 27% (55 playing) | 0.34 / 0.28 |
| guitar | as recorded | 90% / 44% | 98% / 90% | 49% (665 playing) | 0.82 / 0.81 |
| guitar | church | 80% / 59% | 98% / 94% | 48% (665 playing) | 0.73 / 0.70 |
| organ | as recorded | 4% / 0% | 2% / 0% | 75% (161 playing) | 0.46 / 0.19 |
| organ | church | 2% / 0% | 4% / 1% | 29% (161 playing) | 0.20 / 0.12 |
| piano | as recorded | 33% / 5% | 60% / 16% | 76% (660 playing) | 0.82 / 0.81 |
| piano | church | 34% / 5% | 70% / 30% | 67% (660 playing) | 0.76 / 0.75 |
| saxophone | as recorded | 93% / 11% | 92% / 13% | 66% (313 playing) | 0.94 / 0.76 |
| saxophone | church | 76% / 8% | 79% / 12% | 64% (313 playing) | 0.79 / 0.72 |
| trumpet | as recorded | 74% / 11% | 98% / 26% | 30% (143 playing) | 0.69 / 0.51 |
| trumpet | church | 64% / 16% | 87% / 29% | 26% (143 playing) | 0.47 / 0.31 |
| violin | as recorded | 38% / 1% | 47% / 2% | 66% (100 playing) | 0.53 / 0.62 |
| violin | church | 15% / 6% | 41% / 22% | 12% (100 playing) | 0.12 / 0.12 |
| singing | as recorded | 95% / 11% | 97% / 22% | 60% (369 playing) | 0.92 / 0.96 |
| singing | church | 95% / 22% | 96% / 52% | 39% (369 playing) | 0.90 / 0.92 |
