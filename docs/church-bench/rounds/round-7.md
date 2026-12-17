# Round 7 (r7-mn10)

Ear: mn10, head hidden 256, context 4 hops. Test 13.24 hours (99295 hops); train 61.7 h, validation 13.2 h.

### family

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bass | 5.86 | n/a | 89% | n/a | 94% | 97% | 0.014 |  |
| drums | 5.28 | n/a | 91% | n/a | 99% | 99% | 0.025 |  |
| guitars | 4.84 | n/a | 91% | n/a | 85% | 87% | 0.025 |  |
| horns | 0.96 | n/a | 83% | n/a | 15% | 20% | 0.007 |  |
| keys | 12.6 | n/a | 100% | n/a | 100% | 100% | 0.002 |  |
| other | 1.62 | n/a | 62% | n/a | 46% | 50% | 0.027 |  |
| percussion | 3.09 | n/a | 89% | n/a | 73% | 82% | 0.015 |  |
| strings | 2.01 | n/a | 81% | n/a | 85% | 92% | 0.014 |  |
| voices | 8.86 | n/a | 86% | n/a | 99% | 100% | 0.043 |  |
| woodwind | 0.66 | n/a | 88% | n/a | 8% | 10% | 0.009 |  |

### instrument

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accordion | 0.29 | n/a | 75% | n/a | 24% | 25% | 0.006 |  |
| acoustic-guitar | 1.54 | n/a | n/a | n/a | 0% | 0% | 0.021 |  |
| acoustic-piano | 3.51 | n/a | 98% | n/a | 0% | 1% | 0.036 |  |
| agogo-cowbell | 0.32 | n/a | 98% | n/a | 5% | 12% | 0.012 |  |
| backing-vocals | 2.19 | n/a | 80% | n/a | 13% | 14% | 0.007 |  |
| bongos | 0.63 | n/a | n/a | n/a | 0% | 0% | 0.026 |  |
| cajon | 0.7 | n/a | 53% | n/a | 1% | 1% | 0.005 |  |
| cello | 1.06 | n/a | 79% | n/a | 48% | 53% | 0.024 |  |
| choir | 0.95 | n/a | 27% | n/a | 0% | 0% | 0.031 |  |
| clapping | 0.56 | n/a | 71% | n/a | 37% | 60% | 0.015 |  |
| clarinet | 0.33 | n/a | 35% | n/a | 3% | 4% | 0.011 |  |
| congas | 0.92 | n/a | n/a | n/a | 0% | 0% | 0.008 |  |
| congregation-singing | 1.11 | n/a | 82% | n/a | 59% | 59% | 0.019 | yes |
| crowd | 0.04 | n/a | 84% | n/a | 16% | 20% | 0.0 |  |
| djembe | 0.43 | n/a | 54% | n/a | 50% | 66% | 0.013 |  |
| double-bass | 0.96 | n/a | 85% | n/a | 56% | 63% | 0.01 | yes |
| electric-bass | 3.67 | n/a | 78% | n/a | 7% | 10% | 0.027 |  |
| electric-guitar | 3.52 | n/a | 92% | n/a | 2% | 3% | 0.027 |  |
| electric-piano | 3.2 | n/a | 93% | n/a | 6% | 10% | 0.015 |  |
| electronic-kit | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flugelhorn | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flute | 0.34 | n/a | n/a | n/a | 0% | 0% | 0.008 |  |
| gong | 0.05 | n/a | n/a | n/a | 0% | 0% | 0.001 |  |
| hand-drum | none | n/a | n/a | n/a | n/a | n/a |  |  |
| harmonica | 0.35 | n/a | 80% | n/a | 58% | 66% | 0.003 | yes |
| kit | 5.28 | n/a | 91% | n/a | 99% | 99% | 0.025 | yes |
| lead-vocal | 5.43 | n/a | 81% | n/a | 87% | 88% | 0.047 | yes |
| maracas | 0.58 | n/a | 97% | n/a | 76% | 91% | 0.004 | yes |
| organ | 4.25 | n/a | 96% | n/a | 29% | 44% | 0.047 |  |
| playback | 0.41 | n/a | 59% | n/a | 6% | 6% | 0.003 |  |
| saxophone | 0.37 | n/a | n/a | n/a | 0% | 0% | 0.009 |  |
| shaker | 0.49 | n/a | 74% | n/a | 34% | 56% | 0.012 |  |
| shekere | 0.41 | n/a | 94% | n/a | 66% | 70% | 0.012 | yes |
| speech | 1.69 | n/a | 79% | n/a | 90% | 91% | 0.046 |  |
| synth-bass | 2.19 | n/a | 53% | n/a | 5% | 7% | 0.014 |  |
| synth-lead | 1.57 | n/a | n/a | n/a | 0% | 0% | 0.027 |  |
| synth-pad | 1.49 | n/a | 68% | n/a | 1% | 3% | 0.021 |  |
| talking-drum | 0.35 | n/a | 53% | n/a | 0% | 1% | 0.013 |  |
| tambourine | 0.61 | n/a | 92% | n/a | 32% | 39% | 0.013 |  |
| trombone | 0.27 | n/a | 86% | n/a | 7% | 10% | 0.004 |  |
| trumpet | 0.33 | n/a | 81% | n/a | 2% | 4% | 0.004 |  |
| viola | 0.89 | n/a | 71% | n/a | 66% | 72% | 0.017 |  |
| violin | 0.91 | n/a | 71% | n/a | 46% | 54% | 0.014 |  |

### part

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| alto-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| announcements | none | n/a | n/a | n/a | n/a | n/a |  |  |
| crash | 0.26 | n/a | 59% | n/a | 7% | 11% | 0.007 |  |
| cymbals | none | n/a | n/a | n/a | n/a | n/a |  |  |
| drawbar-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| dundun | none | n/a | n/a | n/a | n/a | n/a |  |  |
| gangan | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-lead | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-rhythm | none | n/a | n/a | n/a | n/a | n/a |  |  |
| hi-hat | 0.56 | n/a | 90% | n/a | 61% | 63% | 0.016 | yes |
| kick | 0.52 | n/a | 91% | n/a | 53% | 62% | 0.015 | yes |
| pipe-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| prayer-speech | none | n/a | n/a | n/a | n/a | n/a |  |  |
| preaching | none | n/a | n/a | n/a | n/a | n/a |  |  |
| ride | none | n/a | n/a | n/a | n/a | n/a |  |  |
| snare | 0.53 | n/a | 91% | n/a | 60% | 72% | 0.016 | yes |
| tenor-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| toms | 0.12 | n/a | n/a | n/a | 0% | 0% | 0.007 |  |

## Confusion: the fifteen entries claimed wrongly most often

| Claimed | Wrong hops | Most often really playing |
| --- | --- | --- |
| voices | 10385 | kit (4342), organ (3331), acoustic-piano (3162), electric-bass (3161), electric-piano (2324) |
| lead-vocal | 8470 | choir (3568), organ (2831), kit (2503), acoustic-piano (2484), electric-bass (2338) |
| bass | 5168 | organ (2221), acoustic-piano (1727), lead-vocal (1697), synth-pad (1512), electric-piano (1366) |
| drums | 3674 | organ (1369), lead-vocal (1175), acoustic-piano (1149), speech (919), synth-pad (913) |
| kit | 3664 | organ (1365), lead-vocal (1174), acoustic-piano (1145), speech (917), synth-pad (911) |
| other | 3450 | organ (1305), lead-vocal (1141), kit (1103), acoustic-piano (1066), violin (940) |
| guitars | 3098 | kit (2297), lead-vocal (1556), electric-bass (1220), synth-bass (1120), acoustic-piano (904) |
| speech | 3043 | acoustic-piano (2142), lead-vocal (2018), synth-pad (952), kit (892), electric-bass (702) |
| strings | 3022 | organ (1596), acoustic-piano (1195), lead-vocal (869), choir (662), electric-piano (525) |
| percussion | 2039 | kit (1984), lead-vocal (1558), electric-guitar (1357), electric-bass (1083), synth-bass (868) |
| viola | 1804 | cello (1265), violin (865), organ (704), acoustic-piano (699), double-bass (636) |
| djembe | 1377 | kit (1333), lead-vocal (1257), electric-guitar (1075), bongos (1040), electric-bass (823) |
| violin | 1287 | cello (806), viola (762), organ (746), double-bass (617), acoustic-piano (367) |
| congregation-singing | 1081 | choir (669), organ (576), lead-vocal (394), acoustic-piano (343), synth-pad (255) |
| cello | 990 | double-bass (728), viola (633), violin (453), electric-piano (440), organ (342) |
