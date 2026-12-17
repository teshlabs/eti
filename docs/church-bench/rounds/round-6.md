# Round 6 (r6-mn10)

Ear: mn10, head hidden 512, context 8 hops. Test 13.24 hours (99295 hops); train 61.7 h, validation 13.2 h.

### family

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bass | 5.86 | n/a | 82% | n/a | 97% | 98% | 0.012 |  |
| drums | 5.28 | n/a | 91% | n/a | 99% | 99% | 0.025 |  |
| guitars | 4.84 | n/a | 86% | n/a | 94% | 95% | 0.02 |  |
| horns | 0.96 | n/a | 88% | n/a | 13% | 16% | 0.007 |  |
| keys | 12.6 | n/a | 100% | n/a | 100% | 100% | 0.002 |  |
| other | 1.62 | n/a | 62% | n/a | 53% | 56% | 0.028 |  |
| percussion | 3.09 | n/a | 89% | n/a | 75% | 83% | 0.011 |  |
| strings | 2.01 | n/a | 81% | n/a | 87% | 93% | 0.017 |  |
| voices | 8.86 | n/a | 80% | n/a | 100% | 100% | 0.048 |  |
| woodwind | 0.66 | n/a | 81% | n/a | 7% | 10% | 0.007 |  |

### instrument

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accordion | 0.29 | n/a | 72% | n/a | 28% | 30% | 0.007 |  |
| acoustic-guitar | 1.54 | n/a | n/a | n/a | 0% | 0% | 0.018 |  |
| acoustic-piano | 3.51 | n/a | 98% | n/a | 1% | 3% | 0.04 |  |
| agogo-cowbell | 0.32 | n/a | 91% | n/a | 19% | 36% | 0.015 |  |
| backing-vocals | 2.19 | n/a | 79% | n/a | 31% | 34% | 0.013 |  |
| bongos | 0.63 | n/a | n/a | n/a | 0% | 0% | 0.026 |  |
| cajon | 0.7 | n/a | 50% | n/a | 0% | 1% | 0.003 |  |
| cello | 1.06 | n/a | 78% | n/a | 60% | 66% | 0.023 |  |
| choir | 0.95 | n/a | n/a | n/a | 0% | 0% | 0.077 |  |
| clapping | 0.56 | n/a | 75% | n/a | 43% | 65% | 0.017 |  |
| clarinet | 0.33 | n/a | 41% | n/a | 3% | 4% | 0.011 |  |
| congas | 0.92 | n/a | 60% | n/a | 1% | 2% | 0.009 |  |
| congregation-singing | 1.11 | n/a | 84% | n/a | 62% | 63% | 0.009 | yes |
| crowd | 0.04 | n/a | 93% | n/a | 24% | 31% | 0.001 |  |
| djembe | 0.43 | n/a | 53% | n/a | 54% | 67% | 0.017 |  |
| double-bass | 0.96 | n/a | 87% | n/a | 64% | 69% | 0.014 | yes |
| electric-bass | 3.67 | n/a | 82% | n/a | 4% | 5% | 0.024 |  |
| electric-guitar | 3.52 | n/a | n/a | n/a | 0% | 0% | 0.031 |  |
| electric-piano | 3.2 | n/a | 90% | n/a | 10% | 14% | 0.016 |  |
| electronic-kit | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flugelhorn | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flute | 0.34 | n/a | n/a | n/a | 0% | 0% | 0.006 |  |
| gong | 0.05 | n/a | n/a | n/a | 0% | 0% | 0.001 |  |
| hand-drum | none | n/a | n/a | n/a | n/a | n/a |  |  |
| harmonica | 0.35 | n/a | 79% | n/a | 63% | 71% | 0.002 |  |
| kit | 5.28 | n/a | 92% | n/a | 99% | 99% | 0.024 | yes |
| lead-vocal | 5.43 | n/a | 76% | n/a | 93% | 94% | 0.059 |  |
| maracas | 0.58 | n/a | 96% | n/a | 78% | 91% | 0.004 | yes |
| organ | 4.25 | n/a | 98% | n/a | 30% | 44% | 0.041 |  |
| playback | 0.41 | n/a | 67% | n/a | 12% | 13% | 0.004 |  |
| saxophone | 0.37 | n/a | n/a | n/a | 0% | 0% | 0.065 |  |
| shaker | 0.49 | n/a | 75% | n/a | 32% | 55% | 0.013 |  |
| shekere | 0.41 | n/a | 98% | n/a | 48% | 51% | 0.017 | yes |
| speech | 1.69 | n/a | n/a | n/a | 0% | 0% | 0.102 |  |
| synth-bass | 2.19 | n/a | 54% | n/a | 5% | 8% | 0.023 |  |
| synth-lead | 1.57 | n/a | n/a | n/a | 0% | 0% | 0.018 |  |
| synth-pad | 1.49 | n/a | 69% | n/a | 4% | 7% | 0.03 |  |
| talking-drum | 0.35 | n/a | 46% | n/a | 1% | 1% | 0.017 |  |
| tambourine | 0.61 | n/a | 88% | n/a | 38% | 43% | 0.013 |  |
| trombone | 0.27 | n/a | 86% | n/a | 7% | 9% | 0.005 |  |
| trumpet | 0.33 | n/a | 94% | n/a | 3% | 5% | 0.005 |  |
| viola | 0.89 | n/a | 70% | n/a | 74% | 80% | 0.019 |  |
| violin | 0.91 | n/a | 74% | n/a | 53% | 61% | 0.014 |  |

### part

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| alto-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| announcements | none | n/a | n/a | n/a | n/a | n/a |  |  |
| crash | 0.26 | n/a | 62% | n/a | 11% | 20% | 0.007 |  |
| cymbals | none | n/a | n/a | n/a | n/a | n/a |  |  |
| drawbar-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| dundun | none | n/a | n/a | n/a | n/a | n/a |  |  |
| gangan | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-lead | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-rhythm | none | n/a | n/a | n/a | n/a | n/a |  |  |
| hi-hat | 0.56 | n/a | 87% | n/a | 74% | 76% | 0.018 | yes |
| kick | 0.52 | n/a | 88% | n/a | 74% | 82% | 0.017 | yes |
| pipe-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| prayer-speech | none | n/a | n/a | n/a | n/a | n/a |  |  |
| preaching | none | n/a | n/a | n/a | n/a | n/a |  |  |
| ride | none | n/a | n/a | n/a | n/a | n/a |  |  |
| snare | 0.53 | n/a | 88% | n/a | 72% | 82% | 0.015 | yes |
| tenor-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| toms | 0.12 | n/a | n/a | n/a | 0% | 0% | 0.008 |  |

## Confusion: the fifteen entries claimed wrongly most often

| Claimed | Wrong hops | Most often really playing |
| --- | --- | --- |
| voices | 16143 | organ (5616), kit (5161), acoustic-piano (4807), electric-bass (3963), electric-piano (3956) |
| lead-vocal | 12290 | organ (4721), choir (4665), acoustic-piano (3598), kit (3223), electric-bass (3052) |
| bass | 9432 | organ (4065), choir (3309), acoustic-piano (3277), lead-vocal (2739), electric-piano (2343) |
| guitars | 5757 | kit (3586), lead-vocal (2541), electric-bass (2258), organ (1835), synth-bass (1772) |
| other | 3900 | organ (1439), lead-vocal (1360), acoustic-piano (1267), kit (1232), violin (1001) |
| drums | 3757 | organ (1544), acoustic-piano (1168), lead-vocal (1134), speech (857), synth-pad (823) |
| kit | 3625 | organ (1502), acoustic-piano (1120), lead-vocal (1098), speech (825), synth-pad (796) |
| strings | 2998 | organ (1574), acoustic-piano (1165), lead-vocal (996), choir (572), electric-piano (563) |
| viola | 2150 | cello (1480), violin (990), organ (878), acoustic-piano (857), double-bass (770) |
| percussion | 2081 | kit (2057), lead-vocal (1628), electric-guitar (1489), electric-bass (1084), synth-bass (966) |
| djembe | 1588 | kit (1540), lead-vocal (1453), electric-guitar (1249), bongos (1128), electric-bass (1006) |
| cello | 1349 | double-bass (881), viola (716), violin (638), organ (591), electric-piano (510) |
| backing-vocals | 1346 | kit (1177), lead-vocal (1174), electric-guitar (1019), synth-bass (753), electric-bass (467) |
| violin | 1259 | organ (797), cello (657), viola (588), double-bass (539), acoustic-piano (303) |
| congregation-singing | 980 | choir (541), organ (529), lead-vocal (405), acoustic-piano (285), synth-pad (276) |
