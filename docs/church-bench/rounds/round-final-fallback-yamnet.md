# Round final-fallback-yamnet (final-yamnet)

Ear: yamnet, head hidden 256, context 4 hops. Test 13.24 hours (99295 hops); train 61.7 h, validation 13.2 h.

### family

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bass | 5.86 | n/a | 90% | n/a | 90% | 93% | 0.016 |  |
| drums | 5.28 | n/a | 91% | n/a | 97% | 98% | 0.018 |  |
| guitars | 4.84 | n/a | 90% | n/a | 82% | 84% | 0.02 |  |
| horns | 0.96 | n/a | n/a | n/a | 0% | 0% | 0.003 |  |
| keys | 12.6 | n/a | 100% | n/a | 100% | 100% | 0.002 |  |
| other | 1.62 | n/a | 73% | n/a | 25% | 29% | 0.007 |  |
| percussion | 3.09 | n/a | 88% | n/a | 63% | 73% | 0.034 |  |
| strings | 2.01 | n/a | 84% | n/a | 65% | 71% | 0.013 |  |
| voices | 8.86 | n/a | 86% | n/a | 97% | 97% | 0.046 |  |
| woodwind | 0.66 | n/a | n/a | n/a | 0% | 0% | 0.012 |  |

### instrument

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accordion | 0.29 | n/a | 69% | n/a | 13% | 14% | 0.011 |  |
| acoustic-guitar | 1.54 | n/a | 25% | n/a | 0% | 0% | 0.027 |  |
| acoustic-piano | 3.51 | n/a | 92% | n/a | 0% | 0% | 0.042 |  |
| agogo-cowbell | 0.32 | n/a | n/a | n/a | 0% | 0% | 0.017 |  |
| backing-vocals | 2.19 | n/a | 77% | n/a | 2% | 2% | 0.006 |  |
| bongos | 0.63 | n/a | n/a | n/a | 0% | 0% | 0.005 |  |
| cajon | 0.7 | n/a | n/a | n/a | 0% | 0% | 0.006 |  |
| cello | 1.06 | n/a | 71% | n/a | 10% | 12% | 0.022 |  |
| choir | 0.95 | n/a | 50% | n/a | 0% | 0% | 0.035 |  |
| clapping | 0.56 | n/a | 85% | n/a | 13% | 25% | 0.015 |  |
| clarinet | 0.33 | n/a | 100% | n/a | 0% | 0% | 0.006 |  |
| congas | 0.92 | n/a | 34% | n/a | 1% | 1% | 0.018 |  |
| congregation-singing | 1.11 | n/a | 86% | n/a | 29% | 30% | 0.022 |  |
| crowd | 0.04 | n/a | 86% | n/a | 6% | 8% | 0.0 |  |
| djembe | 0.43 | n/a | 54% | n/a | 27% | 37% | 0.01 |  |
| double-bass | 0.96 | n/a | 93% | n/a | 0% | 0% | 0.016 |  |
| electric-bass | 3.67 | n/a | 80% | n/a | 5% | 7% | 0.018 |  |
| electric-guitar | 3.52 | n/a | n/a | n/a | 0% | 0% | 0.028 |  |
| electric-piano | 3.2 | n/a | n/a | n/a | 0% | 0% | 0.013 |  |
| electronic-kit | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flugelhorn | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flute | 0.34 | n/a | n/a | n/a | 0% | 0% | 0.008 |  |
| gong | 0.05 | n/a | n/a | n/a | 0% | 0% | 0.0 |  |
| hand-drum | none | n/a | n/a | n/a | n/a | n/a |  |  |
| harmonica | 0.35 | n/a | 73% | n/a | 10% | 11% | 0.008 |  |
| kit | 5.28 | n/a | 91% | n/a | 97% | 98% | 0.018 | yes |
| lead-vocal | 5.43 | n/a | 83% | n/a | 78% | 79% | 0.044 | yes |
| maracas | 0.58 | n/a | 83% | n/a | 44% | 68% | 0.007 | yes |
| organ | 4.25 | n/a | 94% | n/a | 19% | 30% | 0.026 |  |
| playback | 0.41 | n/a | 81% | n/a | 1% | 1% | 0.002 |  |
| saxophone | 0.37 | n/a | n/a | n/a | 0% | 0% | 0.01 |  |
| shaker | 0.49 | n/a | 58% | n/a | 3% | 7% | 0.008 |  |
| shekere | 0.41 | n/a | n/a | n/a | 0% | 0% | 0.005 |  |
| speech | 1.69 | n/a | 81% | n/a | 89% | 91% | 0.041 | yes |
| synth-bass | 2.19 | n/a | 64% | n/a | 0% | 1% | 0.018 |  |
| synth-lead | 1.57 | n/a | n/a | n/a | 0% | 0% | 0.028 |  |
| synth-pad | 1.49 | n/a | n/a | n/a | 0% | 0% | 0.013 |  |
| talking-drum | 0.35 | n/a | n/a | n/a | 0% | 0% | 0.016 |  |
| tambourine | 0.61 | n/a | n/a | n/a | 0% | 0% | 0.009 |  |
| trombone | 0.27 | n/a | n/a | n/a | 0% | 0% | 0.007 |  |
| trumpet | 0.33 | n/a | 85% | n/a | 1% | 1% | 0.004 |  |
| viola | 0.89 | n/a | 81% | n/a | 18% | 21% | 0.004 |  |
| violin | 0.91 | n/a | 76% | n/a | 39% | 46% | 0.011 |  |

### part

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| alto-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| announcements | none | n/a | n/a | n/a | n/a | n/a |  |  |
| crash | 0.26 | n/a | 49% | n/a | 2% | 3% | 0.002 |  |
| cymbals | none | n/a | n/a | n/a | n/a | n/a |  |  |
| drawbar-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| dundun | none | n/a | n/a | n/a | n/a | n/a |  |  |
| gangan | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-lead | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-rhythm | none | n/a | n/a | n/a | n/a | n/a |  |  |
| hi-hat | 0.56 | n/a | 100% | n/a | 3% | 3% | 0.011 |  |
| kick | 0.52 | n/a | 100% | n/a | 2% | 1% | 0.011 |  |
| pipe-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| prayer-speech | none | n/a | n/a | n/a | n/a | n/a |  |  |
| preaching | none | n/a | n/a | n/a | n/a | n/a |  |  |
| ride | none | n/a | n/a | n/a | n/a | n/a |  |  |
| snare | 0.53 | n/a | 100% | n/a | 2% | 2% | 0.01 |  |
| tenor-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| toms | 0.12 | n/a | n/a | n/a | 0% | 0% | 0.003 |  |

## Confusion: the fifteen entries claimed wrongly most often

| Claimed | Wrong hops | Most often really playing |
| --- | --- | --- |
| voices | 10374 | kit (4172), organ (3209), acoustic-piano (3183), electric-bass (3098), electric-piano (2396) |
| lead-vocal | 6592 | choir (2531), kit (2523), electric-bass (2248), organ (2131), acoustic-piano (1964) |
| bass | 4367 | organ (1982), acoustic-piano (1696), lead-vocal (1513), synth-pad (1226), electric-piano (912) |
| kit | 3794 | organ (1696), acoustic-piano (1207), lead-vocal (1191), electric-bass (785), synth-pad (699) |
| drums | 3794 | organ (1696), acoustic-piano (1207), lead-vocal (1191), electric-bass (785), synth-pad (699) |
| guitars | 3355 | kit (2504), lead-vocal (1666), electric-bass (1332), synth-bass (1156), organ (1063) |
| speech | 2638 | acoustic-piano (1906), lead-vocal (1675), kit (779), synth-pad (765), electric-bass (656) |
| percussion | 1950 | kit (1858), lead-vocal (1531), electric-guitar (1223), electric-bass (941), synth-bass (852) |
| strings | 1870 | organ (1232), acoustic-piano (469), choir (461), lead-vocal (389), electric-piano (300) |
| other | 1114 | organ (469), violin (386), electric-piano (331), double-bass (317), acoustic-piano (306) |
| violin | 835 | organ (545), viola (435), cello (377), double-bass (286), acoustic-piano (226) |
| djembe | 767 | kit (764), lead-vocal (714), electric-guitar (656), bongos (591), electric-bass (488) |
| maracas | 402 | kit (395), lead-vocal (385), electric-bass (297), electric-guitar (258), organ (170) |
| congregation-singing | 389 | choir (336), acoustic-piano (188), organ (151), lead-vocal (65), electric-bass (53) |
| organ | 375 | acoustic-piano (249), congregation-singing (204), synth-pad (111), lead-vocal (97), electric-piano (97) |
