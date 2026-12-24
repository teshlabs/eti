# Hear everything: the ear retrained on real songs

Trained 210.0 minutes, 5841 steps.

Found = found when playing. Named when not = share of clips without it that still name it.
Ranking is average precision (1.00 is perfect): how well the scores separate clips with the instrument from clips without it, at any bar.

### OpenMIC-2018 test (real songs, never trained or tuned on)

| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |
| --- | --- | --- | --- | --- | --- |
| accordion | as recorded | 30% / 2% | 31% / 2% | 84% (115 playing) | 0.68 / 0.71 |
| accordion | phone speaker | 24% / 1% | 30% / 3% | 76% (115 playing) | 0.59 / 0.61 |
| accordion | church | 8% / 0% | 10% / 1% | 65% (115 playing) | 0.50 / 0.49 |
| banjo | as recorded | 28% / 2% | 35% / 2% | 89% (140 playing) | 0.73 / 0.76 |
| banjo | phone speaker | 34% / 4% | 34% / 2% | 86% (140 playing) | 0.72 / 0.73 |
| banjo | church | 8% / 2% | 10% / 1% | 88% (140 playing) | 0.54 / 0.63 |
| bass guitar | as recorded | 47% / 5% | 60% / 5% | 84% (134 playing) | 0.75 / 0.82 |
| bass guitar | phone speaker | 9% / 2% | 25% / 2% | 82% (134 playing) | 0.59 / 0.70 |
| bass guitar | church | 11% / 1% | 16% / 3% | 70% (134 playing) | 0.57 / 0.64 |
| cello | as recorded | 64% / 7% | 70% / 8% | 88% (226 playing) | 0.88 / 0.91 |
| cello | phone speaker | 30% / 2% | 50% / 5% | 90% (226 playing) | 0.87 / 0.87 |
| cello | church | 22% / 3% | 37% / 4% | 90% (226 playing) | 0.82 / 0.84 |
| clarinet | as recorded | does not pass | does not pass | - (137 playing) | 0.46 / 0.54 |
| clarinet | phone speaker | does not pass | does not pass | - (137 playing) | 0.45 / 0.52 |
| clarinet | church | does not pass | does not pass | - (137 playing) | 0.42 / 0.43 |
| cymbals | as recorded | 70% / 5% | 99% / 16% | 93% (297 playing) | 0.97 / 0.98 |
| cymbals | phone speaker | 45% / 6% | 99% / 18% | 92% (297 playing) | 0.94 / 0.98 |
| cymbals | church | 25% / 2% | 97% / 26% | 89% (297 playing) | 0.94 / 0.98 |
| drums | as recorded | 89% / 12% | 98% / 24% | 89% (278 playing) | 0.97 / 0.96 |
| drums | phone speaker | 78% / 10% | 96% / 25% | 88% (278 playing) | 0.95 / 0.97 |
| drums | church | 81% / 16% | 99% / 34% | 85% (278 playing) | 0.94 / 0.96 |
| flute | as recorded | 34% / 4% | 57% / 10% | 72% (175 playing) | 0.70 / 0.74 |
| flute | phone speaker | 31% / 5% | 48% / 12% | 64% (175 playing) | 0.64 / 0.67 |
| flute | church | 25% / 5% | 47% / 12% | 64% (175 playing) | 0.61 / 0.66 |
| guitar | as recorded | 95% / 7% | 99% / 22% | 90% (286 playing) | 0.99 / 0.99 |
| guitar | phone speaker | 96% / 9% | 99% / 27% | 88% (286 playing) | 0.99 / 0.99 |
| guitar | church | 90% / 10% | 98% / 43% | 81% (286 playing) | 0.98 / 0.98 |
| mallets | as recorded | 56% / 4% | 68% / 8% | 87% (211 playing) | 0.91 / 0.92 |
| mallets | phone speaker | 49% / 3% | 56% / 5% | 90% (211 playing) | 0.89 / 0.90 |
| mallets | church | 39% / 4% | 50% / 8% | 84% (211 playing) | 0.82 / 0.82 |
| mandolin | as recorded | 26% / 3% | 42% / 6% | 75% (193 playing) | 0.68 / 0.67 |
| mandolin | phone speaker | 11% / 2% | 30% / 6% | 69% (193 playing) | 0.65 / 0.65 |
| mandolin | church | 3% / 0% | 20% / 6% | 61% (193 playing) | 0.54 / 0.53 |
| organ | as recorded | 25% / 3% | 41% / 7% | 68% (121 playing) | 0.68 / 0.66 |
| organ | phone speaker | 26% / 3% | 35% / 6% | 71% (121 playing) | 0.67 / 0.65 |
| organ | church | 27% / 7% | 30% / 8% | 60% (121 playing) | 0.56 / 0.52 |
| piano | as recorded | 94% / 7% | 99% / 11% | 95% (285 playing) | 0.99 / 0.99 |
| piano | phone speaker | 92% / 6% | 97% / 13% | 94% (285 playing) | 0.99 / 0.99 |
| piano | church | 86% / 12% | 95% / 18% | 92% (285 playing) | 0.98 / 0.98 |
| saxophone | as recorded | 67% / 9% | 79% / 7% | 92% (305 playing) | 0.90 / 0.93 |
| saxophone | phone speaker | 64% / 11% | 68% / 6% | 91% (305 playing) | 0.88 / 0.92 |
| saxophone | church | 58% / 14% | 60% / 10% | 86% (305 playing) | 0.83 / 0.87 |
| synth or pad | as recorded | 90% / 9% | 94% / 26% | 90% (268 playing) | 0.98 / 0.97 |
| synth or pad | phone speaker | 72% / 7% | 89% / 34% | 86% (268 playing) | 0.97 / 0.94 |
| synth or pad | church | 38% / 4% | 88% / 26% | 89% (268 playing) | 0.93 / 0.93 |
| trombone | as recorded | 33% / 3% | 62% / 7% | 80% (228 playing) | 0.78 / 0.80 |
| trombone | phone speaker | 19% / 3% | 47% / 6% | 80% (228 playing) | 0.69 / 0.74 |
| trombone | church | 10% / 2% | 35% / 6% | 75% (228 playing) | 0.63 / 0.68 |
| trumpet | as recorded | 47% / 4% | 78% / 8% | 86% (318 playing) | 0.85 / 0.89 |
| trumpet | phone speaker | 48% / 6% | 73% / 11% | 82% (318 playing) | 0.79 / 0.85 |
| trumpet | church | 39% / 4% | 70% / 17% | 74% (318 playing) | 0.79 / 0.80 |
| ukulele | as recorded | does not pass | does not pass | - (182 playing) | 0.81 / 0.79 |
| ukulele | phone speaker | does not pass | does not pass | - (182 playing) | 0.76 / 0.78 |
| ukulele | church | does not pass | does not pass | - (182 playing) | 0.68 / 0.69 |
| violin | as recorded | 85% / 8% | 93% / 14% | 92% (394 playing) | 0.97 / 0.97 |
| violin | phone speaker | 88% / 11% | 90% / 12% | 92% (394 playing) | 0.96 / 0.96 |
| violin | church | 63% / 7% | 80% / 18% | 88% (394 playing) | 0.94 / 0.93 |
| singing | as recorded | 96% / 9% | 98% / 13% | 92% (224 playing) | 0.98 / 0.99 |
| singing | phone speaker | 96% / 15% | 98% / 16% | 90% (224 playing) | 0.98 / 0.99 |
| singing | church | 95% / 20% | 97% / 31% | 83% (224 playing) | 0.97 / 0.97 |

### MUSDB18 previews (real songs, as mixed and with the singer, drums or bass taken out of the stems)

| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |
| --- | --- | --- | --- | --- | --- |
| bass guitar | as recorded | 1% / 0% | 0% / 0% | 100% (429 playing) | 0.89 / 0.85 |
| bass guitar | phone speaker | 0% / 0% | 0% / 0% | 0% (429 playing) | 0.81 / 0.77 |
| bass guitar | church | 1% / 0% | 0% / 0% | 100% (429 playing) | 0.85 / 0.83 |
| drums | as recorded | 25% / 0% | 72% / 2% | 99% (432 playing) | 0.98 / 0.98 |
| drums | phone speaker | 17% / 0% | 43% / 4% | 97% (432 playing) | 0.94 / 0.94 |
| drums | church | 17% / 3% | 50% / 16% | 90% (432 playing) | 0.90 / 0.90 |
| singing | as recorded | 78% / 2% | 94% / 4% | 99% (432 playing) | 0.99 / 0.99 |
| singing | phone speaker | 78% / 7% | 92% / 2% | 99% (432 playing) | 0.98 / 0.99 |
| singing | church | 90% / 16% | 92% / 15% | 95% (432 playing) | 0.98 / 0.99 |

### Held-back solo recordings and pads added to real test songs (talking drum and pads have no labelled song set)

| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |
| --- | --- | --- | --- | --- | --- |
| accordion | as recorded | 37% / 0% | 44% / 2% | 92% (27 playing) | 0.80 / 0.85 |
| accordion | phone speaker | 33% / 2% | 33% / 2% | 90% (27 playing) | 0.80 / 0.82 |
| accordion | church | 7% / 0% | 7% / 0% | 100% (27 playing) | 0.73 / 0.72 |
| banjo | as recorded | 0% / 3% | 8% / 5% | 33% (13 playing) | 0.47 / 0.48 |
| banjo | phone speaker | 0% / 3% | 0% / 0% | 0% (13 playing) | 0.44 / 0.47 |
| banjo | church | 0% / 0% | 0% / 0% | 0% (13 playing) | 0.37 / 0.36 |
| bass guitar | as recorded | 6% / 0% | 22% / 8% | 70% (32 playing) | 0.60 / 0.63 |
| bass guitar | phone speaker | 0% / 0% | 9% / 0% | 100% (32 playing) | 0.57 / 0.60 |
| bass guitar | church | 6% / 3% | 12% / 6% | 67% (32 playing) | 0.55 / 0.61 |
| cello | as recorded | 38% / 12% | 44% / 12% | 82% (32 playing) | 0.76 / 0.82 |
| cello | phone speaker | 12% / 0% | 41% / 4% | 93% (32 playing) | 0.81 / 0.84 |
| cello | church | 9% / 4% | 25% / 12% | 73% (32 playing) | 0.77 / 0.79 |
| clarinet | as recorded | does not pass | does not pass | - (12 playing) | 0.59 / 0.46 |
| clarinet | phone speaker | does not pass | does not pass | - (12 playing) | 0.32 / 0.24 |
| clarinet | church | does not pass | does not pass | - (12 playing) | 0.51 / 0.41 |
| cymbals | as recorded | 65% / 0% | 95% / 31% | 89% (43 playing) | 0.98 / 0.98 |
| cymbals | phone speaker | 40% / 6% | 95% / 31% | 89% (43 playing) | 0.95 / 0.97 |
| cymbals | church | 21% / 0% | 95% / 62% | 80% (43 playing) | 0.96 / 0.93 |
| drums | as recorded | 77% / 6% | 98% / 19% | 94% (48 playing) | 0.99 / 0.99 |
| drums | phone speaker | 73% / 6% | 96% / 25% | 92% (48 playing) | 0.98 / 0.98 |
| drums | church | 58% / 6% | 96% / 50% | 85% (48 playing) | 0.95 / 0.95 |
| flute | as recorded | 28% / 0% | 41% / 9% | 75% (29 playing) | 0.74 / 0.70 |
| flute | phone speaker | 17% / 4% | 41% / 14% | 67% (29 playing) | 0.63 / 0.65 |
| flute | church | 10% / 2% | 24% / 2% | 88% (29 playing) | 0.57 / 0.71 |
| guitar | as recorded | 74% / 7% | 95% / 36% | 95% (108 playing) | 0.99 / 0.99 |
| guitar | phone speaker | 67% / 7% | 94% / 50% | 94% (108 playing) | 0.98 / 0.98 |
| guitar | church | 72% / 14% | 98% / 79% | 91% (108 playing) | 0.98 / 0.98 |
| mallets | as recorded | 39% / 0% | 64% / 10% | 88% (36 playing) | 0.92 / 0.88 |
| mallets | phone speaker | 42% / 0% | 69% / 13% | 86% (36 playing) | 0.85 / 0.88 |
| mallets | church | 19% / 3% | 47% / 20% | 74% (36 playing) | 0.74 / 0.73 |
| mandolin | as recorded | 7% / 0% | 33% / 5% | 71% (15 playing) | 0.58 / 0.63 |
| mandolin | phone speaker | 0% / 0% | 13% / 2% | 67% (15 playing) | 0.52 / 0.61 |
| mandolin | church | 0% / 0% | 7% / 5% | 33% (15 playing) | 0.38 / 0.40 |
| organ | as recorded | 12% / 6% | 38% / 15% | 71% (32 playing) | 0.68 / 0.68 |
| organ | phone speaker | 22% / 3% | 34% / 6% | 85% (32 playing) | 0.74 / 0.74 |
| organ | church | 28% / 6% | 31% / 9% | 77% (32 playing) | 0.71 / 0.69 |
| piano | as recorded | 52% / 23% | 76% / 15% | 95% (50 playing) | 0.88 / 0.95 |
| piano | phone speaker | 54% / 15% | 74% / 15% | 95% (50 playing) | 0.92 / 0.95 |
| piano | church | 48% / 8% | 74% / 15% | 95% (50 playing) | 0.95 / 0.96 |
| saxophone | as recorded | 64% / 11% | 82% / 4% | 92% (28 playing) | 0.87 / 0.95 |
| saxophone | phone speaker | 54% / 13% | 64% / 4% | 90% (28 playing) | 0.79 / 0.85 |
| saxophone | church | 50% / 11% | 50% / 11% | 74% (28 playing) | 0.71 / 0.78 |
| synth or pad | as recorded | 52% / 15% | 91% / 46% | 94% (113 playing) | 0.96 / 0.98 |
| synth or pad | phone speaker | 37% / 15% | 91% / 54% | 94% (113 playing) | 0.96 / 0.97 |
| synth or pad | church | 19% / 0% | 87% / 62% | 92% (113 playing) | 0.95 / 0.97 |
| trombone | as recorded | 30% / 2% | 63% / 2% | 95% (30 playing) | 0.85 / 0.85 |
| trombone | phone speaker | 27% / 0% | 43% / 2% | 93% (30 playing) | 0.77 / 0.74 |
| trombone | church | 3% / 2% | 30% / 6% | 75% (30 playing) | 0.61 / 0.68 |
| trumpet | as recorded | 40% / 2% | 64% / 7% | 88% (47 playing) | 0.85 / 0.85 |
| trumpet | phone speaker | 43% / 2% | 66% / 9% | 86% (47 playing) | 0.85 / 0.87 |
| trumpet | church | 36% / 2% | 62% / 18% | 74% (47 playing) | 0.80 / 0.78 |
| ukulele | as recorded | does not pass | does not pass | - (16 playing) | 0.71 / 0.71 |
| ukulele | phone speaker | does not pass | does not pass | - (16 playing) | 0.64 / 0.64 |
| ukulele | church | does not pass | does not pass | - (16 playing) | 0.66 / 0.56 |
| violin | as recorded | 58% / 6% | 73% / 6% | 97% (52 playing) | 0.97 / 0.98 |
| violin | phone speaker | 71% / 6% | 77% / 6% | 98% (52 playing) | 0.97 / 0.97 |
| violin | church | 48% / 11% | 71% / 17% | 92% (52 playing) | 0.95 / 0.95 |
| singing | as recorded | 72% / 7% | 95% / 20% | 92% (39 playing) | 0.96 / 0.98 |
| singing | phone speaker | 82% / 13% | 95% / 33% | 88% (39 playing) | 0.95 / 0.96 |
| singing | church | 82% / 53% | 90% / 53% | 81% (39 playing) | 0.91 / 0.94 |
| talking drum | as recorded | does not pass | does not pass | - (8 playing) | 0.01 / 0.13 |
| talking drum | phone speaker | does not pass | does not pass | - (8 playing) | 0.01 / 0.12 |
| talking drum | church | does not pass | does not pass | - (8 playing) | 0.01 / 0.03 |

### Held-back solo recordings heard alone (named when not = another instrument called this one)

| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |
| --- | --- | --- | --- | --- | --- |
| accordion | as recorded | 43% / 0% | 14% / 0% | 100% (7 playing) | 0.78 / 0.66 |
| accordion | phone speaker | 29% / 0% | 29% / 0% | 100% (7 playing) | 0.47 / 0.59 |
| accordion | church | 14% / 0% | 14% / 0% | 100% (7 playing) | 0.39 / 0.25 |
| bass guitar | as recorded | 70% / 1% | 52% / 0% | 86% (23 playing) | 0.83 / 0.78 |
| bass guitar | phone speaker | 30% / 0% | 13% / 0% | 100% (23 playing) | 0.64 / 0.55 |
| bass guitar | church | 30% / 0% | 39% / 0% | 82% (23 playing) | 0.65 / 0.72 |
| cello | as recorded | 100% / 0% | 64% / 0% | 88% (11 playing) | 1.00 / 0.96 |
| cello | phone speaker | 18% / 0% | 18% / 0% | 67% (11 playing) | 0.74 / 0.57 |
| cello | church | 0% / 0% | 0% / 0% | 0% (11 playing) | 0.14 / 0.08 |
| clarinet | as recorded | does not pass | does not pass | - (2 playing) | 0.58 / 0.33 |
| clarinet | phone speaker | does not pass | does not pass | - (2 playing) | 0.83 / 0.59 |
| clarinet | church | does not pass | does not pass | - (2 playing) | 0.20 / 0.10 |
| cymbals | as recorded | 75% / 1% | 88% / 2% | 37% (8 playing) | 0.88 / 0.69 |
| cymbals | phone speaker | 88% / 4% | 88% / 5% | 21% (8 playing) | 0.80 / 0.73 |
| cymbals | church | 100% / 2% | 100% / 6% | 20% (8 playing) | 0.87 / 0.72 |
| drums | as recorded | 100% / 3% | 100% / 4% | 50% (20 playing) | 1.00 / 0.99 |
| drums | phone speaker | 100% / 6% | 100% / 7% | 37% (20 playing) | 0.99 / 0.94 |
| drums | church | 95% / 5% | 100% / 8% | 33% (20 playing) | 0.90 / 0.86 |
| flute | as recorded | 21% / 0% | 14% / 0% | 67% (14 playing) | 0.69 / 0.50 |
| flute | phone speaker | 21% / 0% | 14% / 0% | 50% (14 playing) | 0.51 / 0.38 |
| flute | church | 29% / 0% | 21% / 0% | 50% (14 playing) | 0.59 / 0.29 |
| guitar | as recorded | 83% / 5% | 88% / 7% | 68% (81 playing) | 0.85 / 0.90 |
| guitar | phone speaker | 82% / 6% | 89% / 10% | 60% (81 playing) | 0.77 / 0.83 |
| guitar | church | 75% / 9% | 80% / 12% | 53% (81 playing) | 0.73 / 0.73 |
| mallets | as recorded | 46% / 0% | 92% / 2% | 57% (13 playing) | 0.64 / 0.90 |
| mallets | phone speaker | 62% / 1% | 92% / 2% | 48% (13 playing) | 0.60 / 0.75 |
| mallets | church | 54% / 1% | 69% / 2% | 45% (13 playing) | 0.56 / 0.58 |
| organ | as recorded | 15% / 0% | 8% / 0% | 100% (13 playing) | 0.64 / 0.32 |
| organ | phone speaker | 15% / 0% | 8% / 0% | 33% (13 playing) | 0.45 / 0.20 |
| organ | church | 15% / 0% | 15% / 0% | 100% (13 playing) | 0.26 / 0.24 |
| piano | as recorded | 59% / 2% | 37% / 1% | 71% (27 playing) | 0.59 / 0.58 |
| piano | phone speaker | 48% / 3% | 48% / 2% | 62% (27 playing) | 0.43 / 0.54 |
| piano | church | 48% / 2% | 48% / 3% | 46% (27 playing) | 0.50 / 0.51 |
| saxophone | as recorded | 60% / 0% | 20% / 0% | 100% (5 playing) | 0.74 / 0.43 |
| saxophone | phone speaker | 60% / 1% | 40% / 0% | 50% (5 playing) | 0.62 / 0.51 |
| saxophone | church | 40% / 2% | 20% / 0% | 50% (5 playing) | 0.34 / 0.39 |
| synth or pad | as recorded | 99% / 6% | 100% / 6% | 74% (80 playing) | 0.89 / 0.99 |
| synth or pad | phone speaker | 92% / 6% | 100% / 7% | 71% (80 playing) | 0.89 / 0.97 |
| synth or pad | church | 66% / 4% | 100% / 9% | 65% (80 playing) | 0.75 / 0.98 |
| trombone | as recorded | 0% / 0% | 0% / 0% | 0% (2 playing) | 0.29 / 0.14 |
| trombone | phone speaker | 0% / 0% | 0% / 0% | 0% (2 playing) | 0.29 / 0.55 |
| trombone | church | 0% / 0% | 0% / 0% | 0% (2 playing) | 0.11 / 0.10 |
| trumpet | as recorded | 88% / 1% | 69% / 1% | 73% (16 playing) | 0.96 / 0.82 |
| trumpet | phone speaker | 100% / 2% | 81% / 0% | 87% (16 playing) | 0.95 / 0.78 |
| trumpet | church | 94% / 0% | 75% / 0% | 86% (16 playing) | 0.97 / 0.86 |
| violin | as recorded | 33% / 0% | 33% / 0% | 100% (9 playing) | 0.44 / 0.40 |
| violin | phone speaker | 44% / 1% | 33% / 0% | 60% (9 playing) | 0.43 / 0.34 |
| violin | church | 22% / 1% | 22% / 1% | 33% (9 playing) | 0.31 / 0.19 |
| singing | as recorded | 76% / 2% | 90% / 4% | 49% (21 playing) | 0.71 / 0.90 |
| singing | phone speaker | 86% / 4% | 90% / 4% | 48% (21 playing) | 0.71 / 0.83 |
| singing | church | 90% / 6% | 95% / 6% | 36% (21 playing) | 0.75 / 0.75 |
| talking drum | as recorded | does not pass | does not pass | - (8 playing) | 0.01 / 0.76 |
| talking drum | phone speaker | does not pass | does not pass | - (8 playing) | 0.01 / 0.66 |
| talking drum | church | does not pass | does not pass | - (8 playing) | 0.01 / 0.56 |

### IRMAS test (real recordings; only the leading instruments are labelled, so named when not is an upper bound)

| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |
| --- | --- | --- | --- | --- | --- |
| cello | as recorded | 31% / 1% | 55% / 1% | 74% (51 playing) | 0.39 / 0.71 |
| cello | church | 2% / 1% | 10% / 1% | 24% (51 playing) | 0.08 / 0.13 |
| clarinet | as recorded | does not pass | does not pass | - (13 playing) | 0.22 / 0.04 |
| clarinet | church | does not pass | does not pass | - (13 playing) | 0.01 / 0.01 |
| flute | as recorded | 64% / 0% | 87% / 3% | 52% (55 playing) | 0.89 / 0.83 |
| flute | church | 46% / 2% | 73% / 9% | 25% (55 playing) | 0.43 / 0.37 |
| guitar | as recorded | 61% / 14% | 97% / 78% | 52% (665 playing) | 0.84 / 0.84 |
| guitar | church | 63% / 29% | 96% / 88% | 49% (665 playing) | 0.74 / 0.72 |
| organ | as recorded | 14% / 0% | 12% / 0% | 86% (161 playing) | 0.47 / 0.34 |
| organ | church | 3% / 0% | 3% / 1% | 38% (161 playing) | 0.20 / 0.15 |
| piano | as recorded | 34% / 4% | 48% / 11% | 78% (660 playing) | 0.83 / 0.80 |
| piano | church | 32% / 5% | 59% / 22% | 70% (660 playing) | 0.76 / 0.75 |
| saxophone | as recorded | 93% / 6% | 94% / 13% | 67% (313 playing) | 0.94 / 0.83 |
| saxophone | church | 84% / 11% | 86% / 15% | 61% (313 playing) | 0.82 / 0.76 |
| trumpet | as recorded | 71% / 8% | 98% / 25% | 30% (143 playing) | 0.69 / 0.49 |
| trumpet | church | 66% / 17% | 92% / 29% | 26% (143 playing) | 0.49 / 0.30 |
| violin | as recorded | 35% / 2% | 56% / 1% | 80% (100 playing) | 0.50 / 0.75 |
| violin | church | 12% / 4% | 42% / 14% | 18% (100 playing) | 0.16 / 0.18 |
| singing | as recorded | 94% / 6% | 98% / 30% | 54% (369 playing) | 0.95 / 0.97 |
| singing | church | 95% / 16% | 96% / 58% | 36% (369 playing) | 0.91 / 0.92 |
