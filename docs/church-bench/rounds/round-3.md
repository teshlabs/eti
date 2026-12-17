# Round 3 (r3-yamnet)

Ear: yamnet, head hidden 256, context 4 hops. Test 7.47 hours (56009 hops); train 34.8 h, validation 7.5 h.

### family

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bass | 3.78 | n/a | 84% | n/a | 92% | 95% | 0.018 |  |
| drums | 3.35 | n/a | 86% | n/a | 99% | 99% | 0.025 |  |
| guitars | 3.02 | n/a | 83% | n/a | 88% | 90% | 0.021 |  |
| horns | 0.56 | n/a | n/a | n/a | 0% | 0% | 0.008 |  |
| keys | 6.94 | n/a | 100% | n/a | 100% | 100% | 0.002 |  |
| other | 0.87 | n/a | 77% | n/a | 19% | 22% | 0.013 |  |
| percussion | 1.97 | n/a | 88% | n/a | 70% | 78% | 0.024 |  |
| strings | 0.92 | n/a | 78% | n/a | 52% | 63% | 0.012 |  |
| voices | 5.07 | n/a | 81% | n/a | 99% | 99% | 0.047 |  |
| woodwind | 0.25 | n/a | n/a | n/a | 0% | 0% | 0.008 |  |

### instrument

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accordion | 0.06 | n/a | 49% | n/a | 5% | 6% | 0.006 |  |
| acoustic-guitar | 1.05 | n/a | 62% | n/a | 0% | 0% | 0.027 |  |
| acoustic-piano | 2.23 | n/a | 97% | n/a | 1% | 1% | 0.03 |  |
| agogo-cowbell | 0.32 | n/a | n/a | n/a | 0% | 0% | 0.022 |  |
| backing-vocals | 1.49 | n/a | 78% | n/a | 2% | 3% | 0.014 |  |
| bongos | 0.28 | n/a | n/a | n/a | 0% | 0% | 0.001 |  |
| cajon | 0.34 | n/a | n/a | n/a | 0% | 0% | 0.005 |  |
| cello | 0.52 | n/a | 68% | n/a | 3% | 4% | 0.023 |  |
| choir | 0.6 | n/a | 11% | n/a | 0% | 0% | 0.052 |  |
| clapping | 0.27 | n/a | 78% | n/a | 9% | 16% | 0.017 |  |
| clarinet | 0.13 | n/a | n/a | n/a | 0% | 0% | 0.004 |  |
| congas | 0.68 | n/a | n/a | n/a | 0% | 0% | 0.014 |  |
| congregation-singing | 0.46 | n/a | 79% | n/a | 28% | 28% | 0.021 |  |
| crowd | 0.01 | n/a | n/a | n/a | 0% | 0% | 0.0 |  |
| djembe | 0.43 | n/a | 69% | n/a | 28% | 40% | 0.009 |  |
| double-bass | 0.42 | n/a | n/a | n/a | 0% | 0% | 0.012 |  |
| electric-bass | 2.36 | n/a | 86% | n/a | 2% | 4% | 0.018 |  |
| electric-guitar | 2.13 | n/a | 63% | n/a | 0% | 0% | 0.027 |  |
| electric-piano | 1.96 | n/a | 86% | n/a | 0% | 0% | 0.035 |  |
| electronic-kit | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flugelhorn | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flute | 0.12 | n/a | n/a | n/a | 0% | 0% | 0.007 |  |
| gong | 0.02 | n/a | n/a | n/a | 0% | 0% | 0.001 |  |
| hand-drum | none | n/a | n/a | n/a | n/a | n/a |  |  |
| harmonica | 0.15 | n/a | 100% | n/a | 1% | 2% | 0.006 |  |
| kit | 3.35 | n/a | 87% | n/a | 99% | 99% | 0.025 | yes |
| lead-vocal | 3.51 | n/a | 77% | n/a | 87% | 89% | 0.044 |  |
| maracas | 0.27 | n/a | 87% | n/a | 31% | 47% | 0.016 |  |
| organ | 2.01 | n/a | 98% | n/a | 8% | 13% | 0.028 |  |
| playback | 0.41 | n/a | 87% | n/a | 4% | 4% | 0.002 |  |
| saxophone | 0.22 | n/a | n/a | n/a | 0% | 0% | 0.016 |  |
| shaker | 0.25 | n/a | 47% | n/a | 1% | 2% | 0.009 |  |
| shekere | 0.41 | n/a | n/a | n/a | 0% | 0% | 0.008 |  |
| speech | 0.54 | n/a | n/a | n/a | 0% | 0% | 0.077 |  |
| synth-bass | 1.42 | n/a | 80% | n/a | 0% | 0% | 0.017 |  |
| synth-lead | 1.04 | n/a | n/a | n/a | 0% | 0% | 0.033 |  |
| synth-pad | 1.11 | n/a | 21% | n/a | 0% | 0% | 0.023 |  |
| talking-drum | 0.35 | n/a | n/a | n/a | 0% | 0% | 0.022 |  |
| tambourine | 0.31 | n/a | n/a | n/a | 0% | 0% | 0.012 |  |
| trombone | 0.14 | n/a | n/a | n/a | 0% | 0% | 0.002 |  |
| trumpet | 0.2 | n/a | n/a | n/a | 0% | 0% | 0.009 |  |
| viola | 0.37 | n/a | 74% | n/a | 16% | 20% | 0.006 |  |
| violin | 0.41 | n/a | 74% | n/a | 31% | 40% | 0.007 |  |

### part

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| alto-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| announcements | none | n/a | n/a | n/a | n/a | n/a |  |  |
| crash | 0.16 | n/a | 56% | n/a | 4% | 6% | 0.002 |  |
| cymbals | none | n/a | n/a | n/a | n/a | n/a |  |  |
| drawbar-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| dundun | none | n/a | n/a | n/a | n/a | n/a |  |  |
| gangan | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-lead | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-rhythm | none | n/a | n/a | n/a | n/a | n/a |  |  |
| hi-hat | 0.35 | n/a | 100% | n/a | 3% | 4% | 0.014 |  |
| kick | 0.32 | n/a | 100% | n/a | 6% | 11% | 0.012 |  |
| pipe-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| prayer-speech | none | n/a | n/a | n/a | n/a | n/a |  |  |
| preaching | none | n/a | n/a | n/a | n/a | n/a |  |  |
| ride | none | n/a | n/a | n/a | n/a | n/a |  |  |
| snare | 0.32 | n/a | 99% | n/a | 5% | 9% | 0.013 |  |
| tenor-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| toms | 0.07 | n/a | n/a | n/a | 0% | 0% | 0.003 |  |

## Confusion: the fifteen entries claimed wrongly most often

| Claimed | Wrong hops | Most often really playing |
| --- | --- | --- |
| voices | 8647 | kit (3200), acoustic-piano (2963), electric-bass (2363), electric-piano (2312), organ (2290) |
| lead-vocal | 6705 | choir (2770), kit (2265), electric-bass (2231), acoustic-piano (2136), organ (2090) |
| bass | 5127 | acoustic-piano (2497), lead-vocal (2063), synth-pad (1882), organ (1675), electric-piano (1440) |
| drums | 4167 | acoustic-piano (2028), lead-vocal (1769), organ (1408), synth-pad (1321), electric-piano (978) |
| guitars | 4126 | kit (2954), lead-vocal (2063), electric-bass (1626), acoustic-piano (1499), synth-bass (1297) |
| kit | 3863 | acoustic-piano (1868), lead-vocal (1648), organ (1320), synth-pad (1211), electric-piano (895) |
| percussion | 1451 | kit (1406), lead-vocal (1011), electric-guitar (833), electric-bass (714), synth-bass (591) |
| strings | 1011 | organ (627), acoustic-piano (315), lead-vocal (255), choir (229), synth-pad (194) |
| djembe | 410 | kit (410), lead-vocal (367), electric-guitar (324), bongos (236), electric-bass (232) |
| other | 374 | acoustic-piano (166), lead-vocal (147), organ (122), kit (119), electric-bass (85) |
| violin | 334 | organ (195), viola (172), cello (169), acoustic-piano (116), double-bass (88) |
| congregation-singing | 248 | choir (207), acoustic-piano (132), organ (75), lead-vocal (50), electric-bass (40) |
| keys | 195 | kit (119), electric-guitar (119), lead-vocal (114), electric-bass (107), backing-vocals (85) |
| viola | 151 | violin (83), acoustic-piano (76), cello (74), organ (42), double-bass (37) |
| maracas | 98 | lead-vocal (96), kit (96), electric-bass (87), electric-guitar (62), organ (53) |
