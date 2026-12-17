# Round 2 (r2-yamnet)

Ear: yamnet, head hidden 256, context 4 hops. Test 7.47 hours (56009 hops); train 34.8 h, validation 7.5 h.

### family

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bass | 3.78 | n/a | 85% | n/a | 87% | 91% | 0.016 |  |
| drums | 3.35 | n/a | 87% | n/a | 97% | 98% | 0.026 |  |
| guitars | 3.02 | n/a | 84% | n/a | 79% | 80% | 0.015 |  |
| horns | 0.56 | n/a | n/a | n/a | 0% | 0% | 0.012 |  |
| keys | 6.94 | n/a | 93% | n/a | 100% | 100% | 0.005 |  |
| other | 0.87 | n/a | 79% | n/a | 18% | 21% | 0.012 |  |
| percussion | 1.97 | n/a | 87% | n/a | 65% | 74% | 0.021 |  |
| strings | 0.92 | n/a | 77% | n/a | 47% | 56% | 0.009 |  |
| voices | 5.07 | n/a | 81% | n/a | 96% | 96% | 0.045 |  |
| woodwind | 0.25 | n/a | n/a | n/a | 0% | 0% | 0.012 |  |

### instrument

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accordion | 0.06 | n/a | 100% | n/a | 1% | 2% | 0.005 |  |
| acoustic-guitar | 1.05 | n/a | 55% | n/a | 0% | 0% | 0.028 |  |
| acoustic-piano | 2.23 | n/a | 79% | n/a | 1% | 1% | 0.038 |  |
| agogo-cowbell | 0.32 | n/a | n/a | n/a | 0% | 0% | 0.021 |  |
| backing-vocals | 1.49 | n/a | 81% | n/a | 2% | 2% | 0.011 |  |
| bongos | 0.28 | n/a | n/a | n/a | 0% | 0% | 0.002 |  |
| cajon | 0.34 | n/a | n/a | n/a | 0% | 0% | 0.002 |  |
| cello | 0.52 | n/a | 70% | n/a | 2% | 3% | 0.023 |  |
| choir | 0.6 | n/a | 9% | n/a | 0% | 0% | 0.046 |  |
| clapping | 0.27 | n/a | 75% | n/a | 7% | 12% | 0.016 |  |
| clarinet | 0.13 | n/a | 75% | n/a | 1% | 1% | 0.007 |  |
| congas | 0.68 | n/a | n/a | n/a | 0% | 0% | 0.013 |  |
| congregation-singing | 0.46 | n/a | 81% | n/a | 20% | 20% | 0.022 |  |
| crowd | 0.01 | n/a | 100% | n/a | 4% | 5% | 0.0 |  |
| djembe | 0.43 | n/a | 72% | n/a | 25% | 36% | 0.008 |  |
| double-bass | 0.42 | n/a | n/a | n/a | 0% | 0% | 0.013 |  |
| electric-bass | 2.36 | n/a | 89% | n/a | 1% | 1% | 0.017 |  |
| electric-guitar | 2.13 | n/a | 70% | n/a | 1% | 1% | 0.025 |  |
| electric-piano | 1.96 | n/a | 77% | n/a | 0% | 0% | 0.039 |  |
| electronic-kit | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flugelhorn | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flute | 0.12 | n/a | n/a | n/a | 0% | 0% | 0.008 |  |
| gong | 0.02 | n/a | n/a | n/a | 0% | 0% | 0.001 |  |
| hand-drum | none | n/a | n/a | n/a | n/a | n/a |  |  |
| harmonica | 0.15 | n/a | 91% | n/a | 4% | 5% | 0.006 |  |
| kit | 3.35 | n/a | 87% | n/a | 97% | 98% | 0.026 | yes |
| lead-vocal | 3.51 | n/a | 78% | n/a | 78% | 79% | 0.04 |  |
| maracas | 0.27 | n/a | 86% | n/a | 30% | 45% | 0.015 |  |
| organ | 2.01 | n/a | 97% | n/a | 8% | 14% | 0.028 |  |
| playback | 0.41 | n/a | 88% | n/a | 2% | 2% | 0.003 |  |
| saxophone | 0.22 | n/a | n/a | n/a | 0% | 0% | 0.015 |  |
| shaker | 0.25 | n/a | 47% | n/a | 1% | 3% | 0.009 |  |
| shekere | 0.41 | n/a | n/a | n/a | 0% | 0% | 0.009 |  |
| speech | 0.54 | n/a | n/a | n/a | 0% | 0% | 0.032 |  |
| synth-bass | 1.42 | n/a | 33% | n/a | 0% | 0% | 0.021 |  |
| synth-lead | 1.04 | n/a | n/a | n/a | 0% | 0% | 0.029 |  |
| synth-pad | 1.11 | n/a | n/a | n/a | 0% | 0% | 0.02 |  |
| talking-drum | 0.35 | n/a | n/a | n/a | 0% | 0% | 0.02 |  |
| tambourine | 0.31 | n/a | n/a | n/a | 0% | 0% | 0.01 |  |
| trombone | 0.14 | n/a | n/a | n/a | 0% | 0% | 0.003 |  |
| trumpet | 0.2 | n/a | n/a | n/a | 0% | 0% | 0.007 |  |
| viola | 0.37 | n/a | 79% | n/a | 11% | 15% | 0.005 |  |
| violin | 0.41 | n/a | 76% | n/a | 26% | 31% | 0.008 |  |

### part

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| alto-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| announcements | none | n/a | n/a | n/a | n/a | n/a |  |  |
| crash | 0.16 | n/a | 47% | n/a | 2% | 4% | 0.002 |  |
| cymbals | none | n/a | n/a | n/a | n/a | n/a |  |  |
| drawbar-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| dundun | none | n/a | n/a | n/a | n/a | n/a |  |  |
| gangan | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-lead | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-rhythm | none | n/a | n/a | n/a | n/a | n/a |  |  |
| hi-hat | 0.35 | n/a | 99% | n/a | 4% | 5% | 0.013 |  |
| kick | 0.32 | n/a | 99% | n/a | 5% | 10% | 0.011 |  |
| pipe-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| prayer-speech | none | n/a | n/a | n/a | n/a | n/a |  |  |
| preaching | none | n/a | n/a | n/a | n/a | n/a |  |  |
| ride | none | n/a | n/a | n/a | n/a | n/a |  |  |
| snare | 0.32 | n/a | 99% | n/a | 4% | 9% | 0.011 |  |
| tenor-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| toms | 0.07 | n/a | n/a | n/a | 0% | 0% | 0.003 |  |

## Confusion: the fifteen entries claimed wrongly most often

| Claimed | Wrong hops | Most often really playing |
| --- | --- | --- |
| voices | 8266 | kit (2869), acoustic-piano (2114), electric-bass (1990), playback (1975), organ (1620) |
| lead-vocal | 5858 | choir (2323), kit (1979), electric-bass (1922), acoustic-piano (1707), organ (1560) |
| bass | 4521 | acoustic-piano (1538), lead-vocal (1417), synth-pad (1251), playback (1244), organ (1168) |
| keys | 3992 | playback (3105), electric-guitar (336), clarinet (289), harmonica (256), kit (238) |
| drums | 3644 | playback (1271), acoustic-piano (1025), lead-vocal (928), organ (826), synth-pad (632) |
| kit | 3472 | playback (1251), acoustic-piano (942), lead-vocal (880), organ (786), synth-pad (580) |
| guitars | 3425 | kit (2409), lead-vocal (1561), electric-bass (1272), synth-bass (1030), acoustic-piano (932) |
| percussion | 1417 | kit (1206), lead-vocal (840), electric-guitar (737), electric-bass (633), synth-bass (494) |
| strings | 962 | organ (536), acoustic-piano (242), lead-vocal (188), choir (186), synth-pad (151) |
| djembe | 320 | kit (314), lead-vocal (285), electric-guitar (244), electric-bass (177), bongos (174) |
| other | 316 | acoustic-piano (147), lead-vocal (119), kit (99), organ (94), backing-vocals (74) |
| violin | 254 | organ (153), viola (119), cello (118), acoustic-piano (68), double-bass (62) |
| congregation-singing | 165 | choir (138), acoustic-piano (89), organ (45), lead-vocal (25), electric-bass (25) |
| maracas | 100 | lead-vocal (95), kit (95), electric-bass (86), electric-guitar (60), backing-vocals (51) |
| viola | 84 | violin (42), acoustic-piano (38), cello (36), clarinet (25), organ (17) |
