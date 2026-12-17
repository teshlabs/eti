# Round 9 (r9-both)

Ear: yamnet+mn10, head hidden 256, context 4 hops. Test 13.24 hours (99295 hops); train 61.7 h, validation 13.2 h.

### family

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bass | 5.86 | n/a | 90% | n/a | 93% | 96% | 0.015 |  |
| drums | 5.28 | n/a | 93% | n/a | 99% | 99% | 0.025 |  |
| guitars | 4.84 | n/a | 90% | n/a | 87% | 89% | 0.013 |  |
| horns | 0.96 | n/a | 87% | n/a | 15% | 19% | 0.007 |  |
| keys | 12.6 | n/a | 100% | n/a | 100% | 100% | 0.002 |  |
| other | 1.62 | n/a | 66% | n/a | 48% | 53% | 0.017 |  |
| percussion | 3.09 | n/a | 91% | n/a | 71% | 81% | 0.016 |  |
| strings | 2.01 | n/a | 80% | n/a | 84% | 91% | 0.016 |  |
| voices | 8.86 | n/a | 86% | n/a | 99% | 99% | 0.048 |  |
| woodwind | 0.66 | n/a | 85% | n/a | 3% | 4% | 0.009 |  |

### instrument

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accordion | 0.29 | n/a | 73% | n/a | 29% | 30% | 0.006 |  |
| acoustic-guitar | 1.54 | n/a | n/a | n/a | 0% | 0% | 0.023 |  |
| acoustic-piano | 3.51 | n/a | 95% | n/a | 1% | 2% | 0.035 |  |
| agogo-cowbell | 0.32 | n/a | n/a | n/a | 0% | 0% | 0.01 |  |
| backing-vocals | 2.19 | n/a | 78% | n/a | 19% | 20% | 0.008 |  |
| bongos | 0.63 | n/a | 0% | n/a | 0% | 0% | 0.02 |  |
| cajon | 0.7 | n/a | n/a | n/a | 0% | 0% | 0.008 |  |
| cello | 1.06 | n/a | 79% | n/a | 47% | 52% | 0.027 |  |
| choir | 0.95 | n/a | 33% | n/a | 2% | 2% | 0.035 |  |
| clapping | 0.56 | n/a | 75% | n/a | 37% | 63% | 0.017 |  |
| clarinet | 0.33 | n/a | 35% | n/a | 1% | 2% | 0.009 |  |
| congas | 0.92 | n/a | n/a | n/a | 0% | 0% | 0.006 |  |
| congregation-singing | 1.11 | n/a | 84% | n/a | 59% | 60% | 0.014 | yes |
| crowd | 0.04 | n/a | 88% | n/a | 28% | 35% | 0.001 |  |
| djembe | 0.43 | n/a | 51% | n/a | 51% | 65% | 0.014 |  |
| double-bass | 0.96 | n/a | 88% | n/a | 52% | 59% | 0.012 | yes |
| electric-bass | 3.67 | n/a | 80% | n/a | 8% | 11% | 0.021 |  |
| electric-guitar | 3.52 | n/a | 93% | n/a | 2% | 2% | 0.023 |  |
| electric-piano | 3.2 | n/a | 92% | n/a | 7% | 11% | 0.023 |  |
| electronic-kit | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flugelhorn | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flute | 0.34 | n/a | n/a | n/a | 0% | 0% | 0.007 |  |
| gong | 0.05 | n/a | n/a | n/a | 0% | 0% | 0.001 |  |
| hand-drum | none | n/a | n/a | n/a | n/a | n/a |  |  |
| harmonica | 0.35 | n/a | 89% | n/a | 47% | 54% | 0.004 | yes |
| kit | 5.28 | n/a | 93% | n/a | 99% | 99% | 0.025 | yes |
| lead-vocal | 5.43 | n/a | 80% | n/a | 87% | 89% | 0.052 | yes |
| maracas | 0.58 | n/a | 97% | n/a | 72% | 88% | 0.005 | yes |
| organ | 4.25 | n/a | 94% | n/a | 30% | 45% | 0.033 |  |
| playback | 0.41 | n/a | 65% | n/a | 11% | 11% | 0.003 |  |
| saxophone | 0.37 | n/a | n/a | n/a | 0% | 0% | 0.009 |  |
| shaker | 0.49 | n/a | 75% | n/a | 31% | 55% | 0.012 |  |
| shekere | 0.41 | n/a | 94% | n/a | 53% | 57% | 0.013 | yes |
| speech | 1.69 | n/a | 78% | n/a | 91% | 92% | 0.045 |  |
| synth-bass | 2.19 | n/a | 56% | n/a | 5% | 7% | 0.015 |  |
| synth-lead | 1.57 | n/a | n/a | n/a | 0% | 0% | 0.027 |  |
| synth-pad | 1.49 | n/a | 71% | n/a | 7% | 9% | 0.022 |  |
| talking-drum | 0.35 | n/a | n/a | n/a | 0% | 0% | 0.014 |  |
| tambourine | 0.61 | n/a | 95% | n/a | 23% | 31% | 0.011 |  |
| trombone | 0.27 | n/a | 88% | n/a | 6% | 10% | 0.006 |  |
| trumpet | 0.33 | n/a | 94% | n/a | 2% | 4% | 0.003 |  |
| viola | 0.89 | n/a | 75% | n/a | 61% | 68% | 0.015 |  |
| violin | 0.91 | n/a | 75% | n/a | 49% | 58% | 0.015 |  |

### part

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| alto-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| announcements | none | n/a | n/a | n/a | n/a | n/a |  |  |
| crash | 0.26 | n/a | 64% | n/a | 5% | 11% | 0.006 |  |
| cymbals | none | n/a | n/a | n/a | n/a | n/a |  |  |
| drawbar-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| dundun | none | n/a | n/a | n/a | n/a | n/a |  |  |
| gangan | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-lead | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-rhythm | none | n/a | n/a | n/a | n/a | n/a |  |  |
| hi-hat | 0.56 | n/a | 92% | n/a | 53% | 56% | 0.015 | yes |
| kick | 0.52 | n/a | 91% | n/a | 52% | 56% | 0.014 | yes |
| pipe-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| prayer-speech | none | n/a | n/a | n/a | n/a | n/a |  |  |
| preaching | none | n/a | n/a | n/a | n/a | n/a |  |  |
| ride | none | n/a | n/a | n/a | n/a | n/a |  |  |
| snare | 0.53 | n/a | 92% | n/a | 48% | 53% | 0.015 | yes |
| tenor-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| toms | 0.12 | n/a | n/a | n/a | 0% | 0% | 0.006 |  |

## Confusion: the fifteen entries claimed wrongly most often

| Claimed | Wrong hops | Most often really playing |
| --- | --- | --- |
| voices | 11068 | kit (4147), organ (3675), acoustic-piano (3296), electric-bass (3122), electric-piano (2549) |
| lead-vocal | 8753 | choir (3949), organ (3029), acoustic-piano (2613), kit (2505), electric-bass (2467) |
| bass | 4781 | organ (2164), acoustic-piano (1619), lead-vocal (1530), choir (1357), synth-pad (1253) |
| guitars | 3412 | kit (2502), lead-vocal (1720), electric-bass (1324), synth-bass (1229), acoustic-piano (1043) |
| speech | 3246 | lead-vocal (2276), acoustic-piano (2133), kit (1183), synth-pad (1016), electric-bass (865) |
| drums | 3151 | organ (1329), lead-vocal (1068), acoustic-piano (962), electric-bass (740), synth-pad (701) |
| kit | 3148 | organ (1328), lead-vocal (1067), acoustic-piano (962), electric-bass (740), synth-pad (700) |
| strings | 3072 | organ (1628), acoustic-piano (1208), lead-vocal (1113), choir (731), synth-pad (661) |
| other | 2986 | organ (1059), lead-vocal (1000), kit (938), electric-piano (863), acoustic-piano (857) |
| percussion | 1659 | kit (1613), lead-vocal (1275), electric-guitar (1185), electric-bass (898), synth-bass (704) |
| djembe | 1551 | kit (1516), lead-vocal (1422), electric-guitar (1247), bongos (1072), electric-bass (997) |
| viola | 1348 | cello (1030), acoustic-piano (633), violin (588), double-bass (484), organ (417) |
| violin | 1101 | organ (671), viola (670), cello (664), double-bass (484), acoustic-piano (318) |
| cello | 967 | double-bass (662), viola (567), violin (415), organ (401), electric-piano (379) |
| congregation-singing | 899 | choir (631), organ (511), acoustic-piano (274), lead-vocal (269), synth-pad (134) |
