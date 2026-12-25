# Hear everything: the ear retrained on real songs

Trained 130.0 minutes, 1847 steps.

Found = found when playing. Named when not = share of clips without it that still name it.
Ranking is average precision (1.00 is perfect): how well the scores separate clips with the instrument from clips without it, at any bar.

### OpenMIC-2018 test (real songs, never trained or tuned on)

| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |
| --- | --- | --- | --- | --- | --- |
| accordion | as recorded | 26% / 1% | does not pass | - (115 playing) | 0.66 / 0.65 |
| accordion | phone speaker | 22% / 1% | does not pass | - (115 playing) | 0.56 / 0.54 |
| accordion | church | 9% / 0% | does not pass | - (115 playing) | 0.50 / 0.44 |
| banjo | as recorded | 26% / 1% | 39% / 4% | 82% (140 playing) | 0.72 / 0.72 |
| banjo | phone speaker | 26% / 2% | 36% / 4% | 79% (140 playing) | 0.69 / 0.66 |
| banjo | church | 6% / 1% | 5% / 1% | 64% (140 playing) | 0.54 / 0.56 |
| bass guitar | as recorded | 63% / 10% | 63% / 9% | 75% (134 playing) | 0.74 / 0.78 |
| bass guitar | phone speaker | 31% / 8% | 40% / 8% | 68% (134 playing) | 0.56 / 0.62 |
| bass guitar | church | 29% / 10% | 40% / 11% | 59% (134 playing) | 0.54 / 0.56 |
| cello | as recorded | 52% / 6% | 69% / 8% | 88% (226 playing) | 0.87 / 0.89 |
| cello | phone speaker | 20% / 1% | 46% / 4% | 92% (226 playing) | 0.85 / 0.84 |
| cello | church | 16% / 2% | 16% / 1% | 92% (226 playing) | 0.83 / 0.79 |
| clarinet | as recorded | does not pass | does not pass | - (137 playing) | 0.43 / 0.55 |
| clarinet | phone speaker | does not pass | does not pass | - (137 playing) | 0.44 / 0.49 |
| clarinet | church | does not pass | does not pass | - (137 playing) | 0.43 / 0.40 |
| cymbals | as recorded | 80% / 8% | 98% / 14% | 94% (297 playing) | 0.98 / 0.98 |
| cymbals | phone speaker | 65% / 6% | 98% / 12% | 94% (297 playing) | 0.96 / 0.98 |
| cymbals | church | 44% / 3% | 95% / 15% | 93% (297 playing) | 0.95 / 0.97 |
| drums | as recorded | 91% / 11% | 97% / 27% | 87% (278 playing) | 0.97 / 0.97 |
| drums | phone speaker | 81% / 11% | 95% / 31% | 85% (278 playing) | 0.96 / 0.97 |
| drums | church | 86% / 22% | 98% / 51% | 78% (278 playing) | 0.95 / 0.96 |
| flute | as recorded | 34% / 3% | 45% / 8% | 73% (175 playing) | 0.70 / 0.74 |
| flute | phone speaker | 27% / 4% | 38% / 8% | 69% (175 playing) | 0.63 / 0.64 |
| flute | church | 18% / 4% | 30% / 7% | 65% (175 playing) | 0.58 / 0.61 |
| guitar | as recorded | 90% / 2% | 98% / 24% | 89% (286 playing) | 0.99 / 0.99 |
| guitar | phone speaker | 91% / 5% | 98% / 31% | 86% (286 playing) | 0.99 / 0.99 |
| guitar | church | 83% / 3% | 96% / 39% | 82% (286 playing) | 0.98 / 0.97 |
| mallets | as recorded | 51% / 4% | 40% / 1% | 97% (211 playing) | 0.91 / 0.91 |
| mallets | phone speaker | 43% / 2% | 26% / 0% | 100% (211 playing) | 0.89 / 0.89 |
| mallets | church | 34% / 3% | 12% / 0% | 100% (211 playing) | 0.81 / 0.82 |
| mandolin | as recorded | 26% / 2% | 33% / 5% | 74% (193 playing) | 0.69 / 0.68 |
| mandolin | phone speaker | 8% / 1% | 19% / 4% | 70% (193 playing) | 0.66 / 0.63 |
| mandolin | church | 0% / 0% | 5% / 1% | 69% (193 playing) | 0.57 / 0.51 |
| organ | as recorded | 25% / 2% | 22% / 3% | 74% (121 playing) | 0.68 / 0.65 |
| organ | phone speaker | 20% / 2% | 22% / 3% | 74% (121 playing) | 0.67 / 0.61 |
| organ | church | 22% / 6% | 11% / 4% | 54% (121 playing) | 0.55 / 0.49 |
| piano | as recorded | 97% / 8% | 99% / 17% | 93% (285 playing) | 0.99 / 0.99 |
| piano | phone speaker | 92% / 7% | 98% / 15% | 94% (285 playing) | 0.99 / 0.99 |
| piano | church | 88% / 12% | 95% / 17% | 92% (285 playing) | 0.98 / 0.98 |
| saxophone | as recorded | 57% / 8% | 85% / 11% | 88% (305 playing) | 0.89 / 0.92 |
| saxophone | phone speaker | 54% / 6% | 76% / 7% | 91% (305 playing) | 0.88 / 0.92 |
| saxophone | church | 40% / 10% | 59% / 10% | 85% (305 playing) | 0.80 / 0.85 |
| synth or pad | as recorded | 70% / 2% | 85% / 14% | 94% (268 playing) | 0.98 / 0.96 |
| synth or pad | phone speaker | 33% / 0% | 71% / 20% | 89% (268 playing) | 0.96 / 0.92 |
| synth or pad | church | 11% / 2% | 59% / 11% | 93% (268 playing) | 0.93 / 0.91 |
| trombone | as recorded | 34% / 3% | 49% / 4% | 86% (228 playing) | 0.75 / 0.80 |
| trombone | phone speaker | 21% / 3% | 27% / 2% | 84% (228 playing) | 0.67 / 0.72 |
| trombone | church | 13% / 2% | 16% / 2% | 79% (228 playing) | 0.62 / 0.65 |
| trumpet | as recorded | 41% / 3% | 70% / 7% | 87% (318 playing) | 0.84 / 0.90 |
| trumpet | phone speaker | 33% / 3% | 54% / 5% | 87% (318 playing) | 0.78 / 0.84 |
| trumpet | church | 30% / 3% | 44% / 6% | 83% (318 playing) | 0.78 / 0.78 |
| ukulele | as recorded | 16% / 0% | does not pass | - (182 playing) | 0.81 / 0.78 |
| ukulele | phone speaker | 18% / 1% | does not pass | - (182 playing) | 0.76 / 0.77 |
| ukulele | church | 0% / 0% | does not pass | - (182 playing) | 0.68 / 0.69 |
| violin | as recorded | 72% / 3% | 88% / 11% | 93% (394 playing) | 0.97 / 0.97 |
| violin | phone speaker | 72% / 5% | 79% / 8% | 94% (394 playing) | 0.96 / 0.96 |
| violin | church | 38% / 3% | 58% / 6% | 94% (394 playing) | 0.93 / 0.93 |
| singing | as recorded | 88% / 7% | 97% / 8% | 95% (224 playing) | 0.98 / 0.99 |
| singing | phone speaker | 94% / 8% | 97% / 9% | 94% (224 playing) | 0.97 / 0.99 |
| singing | church | 91% / 16% | 93% / 15% | 90% (224 playing) | 0.96 / 0.97 |
| string section | as recorded | 92% / 0% | 96% / 0% | 100% (562 playing) | - / - |
| string section | phone speaker | 86% / 0% | 93% / 0% | 100% (562 playing) | - / - |
| string section | church | 79% / 0% | 89% / 0% | 100% (562 playing) | - / - |
| brass section | as recorded | 65% / 0% | 90% / 0% | 100% (367 playing) | - / - |
| brass section | phone speaker | 59% / 0% | 84% / 0% | 100% (367 playing) | - / - |
| brass section | church | 50% / 0% | 77% / 0% | 100% (367 playing) | - / - |
| wind section | as recorded | 41% / 0% | 91% / 0% | 100% (537 playing) | - / - |
| wind section | phone speaker | 36% / 0% | 88% / 0% | 100% (537 playing) | - / - |
| wind section | church | 22% / 0% | 80% / 0% | 100% (537 playing) | - / - |
| orchestra | as recorded | 94% / 0% | 100% / 0% | 100% (1264 playing) | - / - |
| orchestra | phone speaker | 94% / 0% | 99% / 0% | 100% (1264 playing) | - / - |
| orchestra | church | 92% / 0% | 99% / 0% | 100% (1264 playing) | - / - |

### MUSDB18 previews (real songs, as mixed and with the singer, drums or bass taken out of the stems)

| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |
| --- | --- | --- | --- | --- | --- |
| bass guitar | as recorded | 10% / 0% | 2% / 0% | 100% (429 playing) | 0.90 / 0.92 |
| bass guitar | phone speaker | 3% / 0% | 0% / 0% | 100% (429 playing) | 0.82 / 0.82 |
| bass guitar | church | 5% / 1% | 2% / 0% | 100% (429 playing) | 0.85 / 0.87 |
| drums | as recorded | 40% / 0% | 91% / 8% | 97% (432 playing) | 0.98 / 0.99 |
| drums | phone speaker | 27% / 0% | 65% / 8% | 96% (432 playing) | 0.95 / 0.96 |
| drums | church | 29% / 6% | 70% / 28% | 88% (432 playing) | 0.91 / 0.91 |
| singing | as recorded | 64% / 1% | 91% / 0% | 100% (432 playing) | 0.99 / 0.99 |
| singing | phone speaker | 66% / 5% | 88% / 1% | 100% (432 playing) | 0.97 / 0.99 |
| singing | church | 83% / 5% | 86% / 2% | 99% (432 playing) | 0.98 / 0.99 |

### Slakh2100 test songs (real arrangements rendered with sample libraries; every track labelled, sections included)

| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |
| --- | --- | --- | --- | --- | --- |
| accordion | as recorded | 0% / 0% | does not pass | - (12 playing) | 0.04 / 0.04 |
| accordion | phone speaker | 0% / 0% | does not pass | - (12 playing) | 0.04 / 0.04 |
| accordion | church | 0% / 0% | does not pass | - (12 playing) | 0.03 / 0.03 |
| bass guitar | as recorded | 22% / 5% | 82% / 16% | 94% (340 playing) | 0.90 / 0.96 |
| bass guitar | phone speaker | 6% / 1% | 46% / 16% | 90% (339 playing) | 0.83 / 0.89 |
| bass guitar | church | 12% / 4% | 67% / 29% | 88% (344 playing) | 0.85 / 0.91 |
| clarinet | as recorded | does not pass | does not pass | - (17 playing) | 0.19 / 0.18 |
| clarinet | phone speaker | does not pass | does not pass | - (17 playing) | 0.14 / 0.09 |
| clarinet | church | does not pass | does not pass | - (18 playing) | 0.12 / 0.07 |
| drums | as recorded | 69% / 3% | 99% / 24% | 94% (352 playing) | 0.99 / 1.00 |
| drums | phone speaker | 65% / 3% | 98% / 26% | 94% (363 playing) | 0.98 / 0.99 |
| drums | church | 52% / 12% | 97% / 66% | 86% (362 playing) | 0.94 / 0.96 |
| flute | as recorded | 12% / 0% | 8% / 0% | 50% (24 playing) | 0.29 / 0.24 |
| flute | phone speaker | 11% / 0% | 7% / 0% | 67% (28 playing) | 0.27 / 0.25 |
| flute | church | 4% / 2% | 4% / 1% | 25% (26 playing) | 0.21 / 0.18 |
| guitar | as recorded | 44% / 20% | 92% / 46% | 84% (323 playing) | 0.83 / 0.94 |
| guitar | phone speaker | 48% / 21% | 93% / 56% | 83% (332 playing) | 0.87 / 0.92 |
| guitar | church | 58% / 34% | 91% / 69% | 80% (333 playing) | 0.87 / 0.91 |
| mallets | as recorded | 4% / 0% | 4% / 0% | 100% (25 playing) | 0.36 / 0.34 |
| mallets | phone speaker | 8% / 0% | 4% / 0% | 100% (26 playing) | 0.24 / 0.26 |
| mallets | church | 17% / 0% | 3% / 0% | 100% (29 playing) | 0.36 / 0.32 |
| organ | as recorded | 5% / 0% | 2% / 0% | 100% (64 playing) | 0.36 / 0.49 |
| organ | phone speaker | 2% / 0% | 3% / 0% | 100% (58 playing) | 0.32 / 0.42 |
| organ | church | 14% / 2% | 6% / 1% | 57% (65 playing) | 0.31 / 0.34 |
| piano | as recorded | 47% / 19% | 82% / 42% | 82% (297 playing) | 0.87 / 0.92 |
| piano | phone speaker | 60% / 21% | 81% / 34% | 83% (285 playing) | 0.87 / 0.89 |
| piano | church | 46% / 18% | 80% / 52% | 73% (273 playing) | 0.83 / 0.84 |
| saxophone | as recorded | 24% / 0% | 28% / 0% | 93% (51 playing) | 0.62 / 0.62 |
| saxophone | phone speaker | 28% / 0% | 17% / 0% | 100% (54 playing) | 0.48 / 0.51 |
| saxophone | church | 11% / 2% | 8% / 0% | 100% (53 playing) | 0.30 / 0.40 |
| synth or pad | as recorded | 20% / 4% | 50% / 8% | 78% (138 playing) | 0.56 / 0.75 |
| synth or pad | phone speaker | 8% / 2% | 46% / 12% | 68% (143 playing) | 0.54 / 0.68 |
| synth or pad | church | 1% / 1% | 30% / 14% | 55% (138 playing) | 0.36 / 0.55 |
| trombone | as recorded | 21% / 0% | 0% / 0% | 0% (14 playing) | 0.47 / 0.46 |
| trombone | phone speaker | 14% / 0% | 0% / 0% | 0% (14 playing) | 0.39 / 0.31 |
| trombone | church | 0% / 0% | 0% / 0% | 0% (17 playing) | 0.24 / 0.25 |
| trumpet | as recorded | 8% / 0% | 8% / 1% | 20% (12 playing) | 0.30 / 0.21 |
| trumpet | phone speaker | 7% / 0% | 0% / 0% | 0% (14 playing) | 0.21 / 0.15 |
| trumpet | church | 0% / 0% | 0% / 0% | 0% (9 playing) | 0.11 / 0.10 |
| violin | as recorded | 20% / 0% | 20% / 0% | 100% (10 playing) | 0.47 / 0.52 |
| violin | phone speaker | 44% / 0% | 33% / 0% | 100% (9 playing) | 0.64 / 0.71 |
| violin | church | 17% / 1% | 33% / 0% | 67% (6 playing) | 0.23 / 0.25 |
| string section | as recorded | 54% / 5% | 80% / 10% | 88% (194 playing) | 0.89 / 0.92 |
| string section | phone speaker | 57% / 9% | 80% / 18% | 81% (202 playing) | 0.84 / 0.90 |
| string section | church | 56% / 17% | 75% / 25% | 75% (206 playing) | 0.75 / 0.82 |
| brass section | as recorded | 22% / 2% | 36% / 3% | 62% (58 playing) | 0.49 / 0.53 |
| brass section | phone speaker | 17% / 2% | 30% / 3% | 55% (54 playing) | 0.38 / 0.38 |
| brass section | church | 20% / 3% | 24% / 4% | 40% (49 playing) | 0.28 / 0.34 |
| wind section | as recorded | 11% / 0% | 42% / 4% | 78% (116 playing) | 0.72 / 0.70 |
| wind section | phone speaker | 9% / 0% | 33% / 7% | 66% (132 playing) | 0.60 / 0.57 |
| wind section | church | 8% / 1% | 21% / 6% | 56% (126 playing) | 0.49 / 0.47 |
| orchestra | as recorded | 67% / 10% | 96% / 51% | 77% (273 playing) | 0.94 / 0.95 |
| orchestra | phone speaker | 70% / 14% | 96% / 57% | 77% (275 playing) | 0.91 / 0.93 |
| orchestra | church | 78% / 37% | 98% / 76% | 72% (278 playing) | 0.84 / 0.88 |

### Held-back solo recordings and pads added to real test songs (talking drum and pads have no labelled song set)

| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |
| --- | --- | --- | --- | --- | --- |
| accordion | as recorded | 16% / 2% | does not pass | - (38 playing) | 0.73 / 0.75 |
| accordion | phone speaker | 24% / 2% | does not pass | - (38 playing) | 0.74 / 0.69 |
| accordion | church | 5% / 0% | does not pass | - (38 playing) | 0.62 / 0.61 |
| banjo | as recorded | 7% / 2% | 33% / 4% | 71% (15 playing) | 0.49 / 0.60 |
| banjo | phone speaker | 0% / 2% | 27% / 4% | 67% (15 playing) | 0.41 / 0.50 |
| banjo | church | 7% / 0% | 13% / 0% | 100% (15 playing) | 0.48 / 0.50 |
| bass guitar | as recorded | 11% / 2% | 46% / 2% | 93% (28 playing) | 0.60 / 0.79 |
| bass guitar | phone speaker | 4% / 2% | 21% / 12% | 55% (28 playing) | 0.53 / 0.63 |
| bass guitar | church | 4% / 8% | 32% / 12% | 64% (28 playing) | 0.48 / 0.65 |
| cello | as recorded | 27% / 0% | 46% / 11% | 81% (37 playing) | 0.81 / 0.82 |
| cello | phone speaker | 5% / 0% | 32% / 11% | 75% (37 playing) | 0.77 / 0.77 |
| cello | church | 8% / 0% | 8% / 3% | 75% (37 playing) | 0.71 / 0.71 |
| clarinet | as recorded | does not pass | does not pass | - (13 playing) | 0.52 / 0.44 |
| clarinet | phone speaker | does not pass | does not pass | - (13 playing) | 0.61 / 0.41 |
| clarinet | church | does not pass | does not pass | - (13 playing) | 0.47 / 0.34 |
| cymbals | as recorded | 81% / 0% | 96% / 24% | 93% (73 playing) | 0.99 / 0.99 |
| cymbals | phone speaker | 73% / 0% | 97% / 24% | 93% (73 playing) | 0.99 / 0.99 |
| cymbals | church | 55% / 5% | 88% / 29% | 91% (73 playing) | 0.96 / 0.97 |
| drums | as recorded | 78% / 10% | 98% / 35% | 92% (79 playing) | 0.97 / 0.98 |
| drums | phone speaker | 81% / 20% | 94% / 40% | 90% (79 playing) | 0.96 / 0.97 |
| drums | church | 75% / 30% | 96% / 65% | 85% (79 playing) | 0.95 / 0.94 |
| flute | as recorded | 26% / 4% | 29% / 4% | 85% (38 playing) | 0.75 / 0.75 |
| flute | phone speaker | 16% / 4% | 34% / 8% | 76% (38 playing) | 0.71 / 0.68 |
| flute | church | 10% / 2% | 13% / 4% | 71% (38 playing) | 0.63 / 0.67 |
| guitar | as recorded | 59% / 6% | 91% / 28% | 96% (116 playing) | 0.97 / 0.99 |
| guitar | phone speaker | 58% / 6% | 90% / 44% | 93% (116 playing) | 0.97 / 0.97 |
| guitar | church | 51% / 22% | 90% / 56% | 91% (116 playing) | 0.95 / 0.96 |
| mallets | as recorded | 36% / 0% | 36% / 0% | 100% (47 playing) | 0.92 / 0.93 |
| mallets | phone speaker | 28% / 0% | 21% / 0% | 100% (47 playing) | 0.85 / 0.84 |
| mallets | church | 23% / 0% | 15% / 0% | 100% (47 playing) | 0.85 / 0.84 |
| mandolin | as recorded | 0% / 0% | 21% / 4% | 67% (19 playing) | 0.59 / 0.71 |
| mandolin | phone speaker | 0% / 0% | 10% / 2% | 67% (19 playing) | 0.49 / 0.67 |
| mandolin | church | 0% / 0% | 5% / 0% | 100% (19 playing) | 0.44 / 0.50 |
| organ | as recorded | 10% / 2% | 13% / 4% | 80% (62 playing) | 0.71 / 0.77 |
| organ | phone speaker | 13% / 4% | 21% / 4% | 87% (62 playing) | 0.74 / 0.78 |
| organ | church | 11% / 4% | 10% / 4% | 75% (62 playing) | 0.72 / 0.74 |
| piano | as recorded | 62% / 20% | 88% / 27% | 91% (48 playing) | 0.92 / 0.94 |
| piano | phone speaker | 69% / 13% | 88% / 40% | 88% (48 playing) | 0.95 / 0.95 |
| piano | church | 60% / 20% | 85% / 33% | 89% (48 playing) | 0.94 / 0.94 |
| saxophone | as recorded | 54% / 6% | 77% / 11% | 82% (35 playing) | 0.81 / 0.89 |
| saxophone | phone speaker | 43% / 4% | 74% / 8% | 87% (35 playing) | 0.75 / 0.83 |
| saxophone | church | 23% / 15% | 40% / 21% | 56% (35 playing) | 0.57 / 0.62 |
| synth or pad | as recorded | 31% / 6% | 75% / 12% | 98% (114 playing) | 0.97 / 0.98 |
| synth or pad | phone speaker | 15% / 0% | 78% / 38% | 94% (114 playing) | 0.96 / 0.97 |
| synth or pad | church | 2% / 0% | 69% / 12% | 98% (114 playing) | 0.94 / 0.97 |
| trombone | as recorded | 26% / 3% | 43% / 3% | 88% (35 playing) | 0.71 / 0.81 |
| trombone | phone speaker | 20% / 6% | 29% / 3% | 83% (35 playing) | 0.65 / 0.76 |
| trombone | church | 6% / 2% | 11% / 0% | 100% (35 playing) | 0.61 / 0.71 |
| trumpet | as recorded | 31% / 1% | 54% / 0% | 100% (48 playing) | 0.82 / 0.88 |
| trumpet | phone speaker | 21% / 0% | 46% / 4% | 88% (48 playing) | 0.72 / 0.78 |
| trumpet | church | 23% / 1% | 31% / 10% | 68% (48 playing) | 0.64 / 0.67 |
| ukulele | as recorded | 5% / 0% | does not pass | - (21 playing) | 0.70 / 0.77 |
| ukulele | phone speaker | 5% / 2% | does not pass | - (21 playing) | 0.65 / 0.71 |
| ukulele | church | 0% / 0% | does not pass | - (21 playing) | 0.57 / 0.74 |
| violin | as recorded | 47% / 4% | 75% / 8% | 96% (64 playing) | 0.96 / 0.96 |
| violin | phone speaker | 61% / 0% | 72% / 12% | 94% (64 playing) | 0.98 / 0.97 |
| violin | church | 27% / 0% | 39% / 0% | 100% (64 playing) | 0.95 / 0.95 |
| singing | as recorded | 60% / 5% | 87% / 5% | 98% (60 playing) | 0.97 / 0.98 |
| singing | phone speaker | 78% / 16% | 88% / 21% | 93% (60 playing) | 0.96 / 0.98 |
| singing | church | 83% / 16% | 87% / 10% | 96% (60 playing) | 0.97 / 0.99 |
| talking drum | as recorded | does not pass | does not pass | - (10 playing) | 0.01 / 0.36 |
| talking drum | phone speaker | does not pass | does not pass | - (10 playing) | 0.01 / 0.21 |
| talking drum | church | does not pass | does not pass | - (10 playing) | 0.01 / 0.25 |
| string section | as recorded | 78% / 0% | 94% / 0% | 100% (92 playing) | - / - |
| string section | phone speaker | 75% / 0% | 89% / 0% | 100% (92 playing) | - / - |
| string section | church | 62% / 0% | 88% / 0% | 100% (92 playing) | - / - |
| brass section | as recorded | 52% / 0% | 81% / 0% | 100% (59 playing) | - / - |
| brass section | phone speaker | 41% / 0% | 73% / 0% | 100% (59 playing) | - / - |
| brass section | church | 32% / 0% | 58% / 0% | 100% (59 playing) | - / - |
| wind section | as recorded | 36% / 0% | 85% / 0% | 100% (78 playing) | - / - |
| wind section | phone speaker | 26% / 0% | 80% / 0% | 100% (78 playing) | - / - |
| wind section | church | 10% / 0% | 69% / 0% | 100% (78 playing) | - / - |
| orchestra | as recorded | 83% / 0% | 98% / 0% | 100% (203 playing) | - / - |
| orchestra | phone speaker | 86% / 0% | 99% / 0% | 100% (203 playing) | - / - |
| orchestra | church | 81% / 0% | 98% / 0% | 100% (203 playing) | - / - |

### Held-back solo recordings heard alone (named when not = another instrument called this one)

| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |
| --- | --- | --- | --- | --- | --- |
| accordion | as recorded | 10% / 0% | does not pass | - (10 playing) | 0.58 / 0.58 |
| accordion | phone speaker | 50% / 0% | does not pass | - (10 playing) | 0.67 / 0.69 |
| accordion | church | 10% / 0% | does not pass | - (10 playing) | 0.33 / 0.15 |
| bass guitar | as recorded | 65% / 3% | 41% / 1% | 58% (17 playing) | 0.55 / 0.52 |
| bass guitar | phone speaker | 47% / 1% | 12% / 0% | 40% (17 playing) | 0.46 / 0.27 |
| bass guitar | church | 47% / 1% | 29% / 0% | 71% (17 playing) | 0.50 / 0.45 |
| cello | as recorded | 47% / 0% | 60% / 0% | 100% (15 playing) | 0.90 / 0.84 |
| cello | phone speaker | 7% / 0% | 27% / 0% | 80% (15 playing) | 0.53 / 0.50 |
| cello | church | 0% / 0% | 0% / 0% | 0% (15 playing) | 0.42 / 0.21 |
| clarinet | as recorded | does not pass | does not pass | - (2 playing) | 1.00 / 1.00 |
| clarinet | phone speaker | does not pass | does not pass | - (2 playing) | 1.00 / 1.00 |
| clarinet | church | does not pass | does not pass | - (2 playing) | 0.75 / 0.62 |
| cymbals | as recorded | 100% / 2% | 100% / 1% | 81% (35 playing) | 1.00 / 1.00 |
| cymbals | phone speaker | 100% / 5% | 100% / 3% | 64% (35 playing) | 1.00 / 0.98 |
| cymbals | church | 100% / 3% | 100% / 4% | 58% (35 playing) | 0.99 / 0.99 |
| drums | as recorded | 98% / 3% | 98% / 3% | 73% (45 playing) | 0.97 / 0.93 |
| drums | phone speaker | 100% / 7% | 91% / 5% | 57% (45 playing) | 0.94 / 0.82 |
| drums | church | 87% / 7% | 84% / 6% | 51% (45 playing) | 0.86 / 0.79 |
| flute | as recorded | 62% / 0% | 38% / 0% | 83% (13 playing) | 0.85 / 0.71 |
| flute | phone speaker | 54% / 0% | 46% / 0% | 75% (13 playing) | 0.82 / 0.73 |
| flute | church | 46% / 0% | 31% / 0% | 57% (13 playing) | 0.61 / 0.58 |
| guitar | as recorded | 70% / 3% | 66% / 2% | 85% (77 playing) | 0.85 / 0.84 |
| guitar | phone speaker | 61% / 3% | 68% / 4% | 68% (77 playing) | 0.74 / 0.74 |
| guitar | church | 57% / 3% | 51% / 4% | 61% (77 playing) | 0.66 / 0.62 |
| mallets | as recorded | 16% / 0% | 79% / 0% | 94% (19 playing) | 0.69 / 0.94 |
| mallets | phone speaker | 21% / 0% | 42% / 0% | 100% (19 playing) | 0.48 / 0.78 |
| mallets | church | 16% / 1% | 21% / 0% | 100% (19 playing) | 0.52 / 0.71 |
| organ | as recorded | 20% / 0% | 25% / 0% | 100% (40 playing) | 0.78 / 0.68 |
| organ | phone speaker | 18% / 0% | 15% / 0% | 100% (40 playing) | 0.57 / 0.45 |
| organ | church | 18% / 0% | 18% / 0% | 88% (40 playing) | 0.40 / 0.47 |
| piano | as recorded | 60% / 4% | 40% / 0% | 75% (15 playing) | 0.63 / 0.62 |
| piano | phone speaker | 47% / 2% | 60% / 0% | 75% (15 playing) | 0.27 / 0.68 |
| piano | church | 53% / 5% | 67% / 2% | 48% (15 playing) | 0.18 / 0.43 |
| saxophone | as recorded | 50% / 0% | 50% / 0% | 25% (2 playing) | 0.70 / 0.28 |
| saxophone | phone speaker | 50% / 0% | 50% / 0% | 50% (2 playing) | 0.54 / 0.27 |
| saxophone | church | 50% / 0% | 0% / 0% | 0% (2 playing) | 0.18 / 0.07 |
| synth or pad | as recorded | 80% / 1% | 100% / 2% | 87% (80 playing) | 0.94 / 1.00 |
| synth or pad | phone speaker | 56% / 0% | 100% / 4% | 80% (80 playing) | 0.91 / 0.99 |
| synth or pad | church | 8% / 0% | 98% / 3% | 81% (80 playing) | 0.60 / 0.97 |
| trombone | as recorded | 100% / 0% | 0% / 0% | 0% (3 playing) | 0.48 / 0.64 |
| trombone | phone speaker | 67% / 1% | 33% / 0% | 50% (3 playing) | 0.31 / 0.48 |
| trombone | church | 0% / 0% | 0% / 0% | 0% (3 playing) | 0.27 / 0.35 |
| trumpet | as recorded | 50% / 1% | 40% / 0% | 67% (10 playing) | 0.46 / 0.52 |
| trumpet | phone speaker | 40% / 2% | 40% / 1% | 50% (10 playing) | 0.23 / 0.39 |
| trumpet | church | 20% / 0% | 20% / 0% | 67% (10 playing) | 0.35 / 0.28 |
| violin | as recorded | 29% / 0% | 29% / 1% | 33% (7 playing) | 0.47 / 0.30 |
| violin | phone speaker | 14% / 0% | 29% / 1% | 29% (7 playing) | 0.30 / 0.21 |
| violin | church | 14% / 0% | 14% / 0% | 50% (7 playing) | 0.31 / 0.20 |
| singing | as recorded | 62% / 2% | 85% / 2% | 69% (40 playing) | 0.58 / 0.87 |
| singing | phone speaker | 57% / 2% | 82% / 3% | 64% (40 playing) | 0.62 / 0.85 |
| singing | church | 65% / 3% | 80% / 4% | 56% (40 playing) | 0.61 / 0.81 |
| talking drum | as recorded | does not pass | does not pass | - (10 playing) | 0.01 / 0.41 |
| talking drum | phone speaker | does not pass | does not pass | - (10 playing) | 0.01 / 0.25 |
| talking drum | church | does not pass | does not pass | - (10 playing) | 0.01 / 0.12 |
| string section | as recorded | 82% / 3% | 59% / 2% | 56% (22 playing) | 0.75 / 0.70 |
| string section | phone speaker | 46% / 2% | 36% / 2% | 42% (22 playing) | 0.42 / 0.41 |
| string section | church | 36% / 3% | 14% / 2% | 20% (22 playing) | 0.30 / 0.19 |
| brass section | as recorded | 85% / 1% | 77% / 1% | 53% (13 playing) | 0.76 / 0.80 |
| brass section | phone speaker | 62% / 3% | 69% / 3% | 33% (13 playing) | 0.45 / 0.61 |
| brass section | church | 46% / 1% | 38% / 1% | 36% (13 playing) | 0.61 / 0.47 |
| wind section | as recorded | 65% / 1% | 53% / 1% | 50% (17 playing) | 0.66 / 0.58 |
| wind section | phone speaker | 65% / 2% | 65% / 3% | 39% (17 playing) | 0.61 / 0.60 |
| wind section | church | 59% / 2% | 65% / 3% | 36% (17 playing) | 0.50 / 0.43 |
| orchestra | as recorded | 94% / 9% | 85% / 5% | 60% (52 playing) | 0.76 / 0.77 |
| orchestra | phone speaker | 94% / 14% | 86% / 12% | 37% (52 playing) | 0.60 / 0.65 |
| orchestra | church | 81% / 15% | 73% / 15% | 29% (52 playing) | 0.54 / 0.44 |

### IRMAS test (real recordings; only the leading instruments are labelled, so named when not is an upper bound)

| Instrument | Heard | AudioSet outputs: found / named when not | New outputs: found / named when not | New outputs: right when named | Ranking AudioSet / new |
| --- | --- | --- | --- | --- | --- |
| cello | as recorded | 14% / 0% | 55% / 0% | 82% (51 playing) | 0.47 / 0.81 |
| cello | church | 2% / 0% | 8% / 0% | 57% (51 playing) | 0.08 / 0.25 |
| clarinet | as recorded | does not pass | does not pass | - (13 playing) | 0.38 / 0.12 |
| clarinet | church | does not pass | does not pass | - (13 playing) | 0.01 / 0.02 |
| flute | as recorded | 64% / 0% | 71% / 0% | 98% (55 playing) | 0.90 / 0.87 |
| flute | church | 34% / 1% | 34% / 1% | 54% (55 playing) | 0.42 / 0.44 |
| guitar | as recorded | 51% / 8% | 92% / 49% | 62% (665 playing) | 0.83 / 0.83 |
| guitar | church | 49% / 20% | 89% / 82% | 49% (665 playing) | 0.72 / 0.71 |
| organ | as recorded | 9% / 0% | 1% / 0% | 100% (161 playing) | 0.51 / 0.36 |
| organ | church | 6% / 0% | 2% / 0% | 100% (161 playing) | 0.27 / 0.28 |
| piano | as recorded | 39% / 5% | 67% / 24% | 71% (660 playing) | 0.82 / 0.79 |
| piano | church | 33% / 7% | 69% / 31% | 66% (660 playing) | 0.73 / 0.73 |
| saxophone | as recorded | 86% / 2% | 94% / 12% | 69% (313 playing) | 0.94 / 0.89 |
| saxophone | church | 71% / 5% | 82% / 11% | 67% (313 playing) | 0.82 / 0.83 |
| trumpet | as recorded | 68% / 4% | 86% / 18% | 35% (143 playing) | 0.71 / 0.56 |
| trumpet | church | 57% / 11% | 60% / 18% | 27% (143 playing) | 0.51 / 0.31 |
| violin | as recorded | 6% / 0% | 40% / 1% | 83% (100 playing) | 0.55 / 0.74 |
| violin | church | 3% / 1% | 7% / 1% | 27% (100 playing) | 0.16 / 0.17 |
| singing | as recorded | 84% / 3% | 92% / 2% | 95% (369 playing) | 0.94 / 0.98 |
| singing | church | 93% / 11% | 94% / 11% | 76% (369 playing) | 0.90 / 0.94 |
