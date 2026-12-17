# Round final (final-mn10)

Ear: mn10, head hidden 256, context 4 hops. Test 13.24 hours (99295 hops); train 61.7 h, validation 13.2 h.

### family

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bass | 5.86 | 100% | 89% | 0% | 94% | 97% | 0.014 |  |
| drums | 5.28 | 96% | 91% | 2% | 99% | 99% | 0.025 |  |
| guitars | 4.84 | 18% | 91% | 0% | 85% | 87% | 0.025 |  |
| horns | 0.96 | 61% | 83% | 3% | 15% | 20% | 0.007 |  |
| keys | 12.6 | 100% | 100% | 4% | 100% | 100% | 0.002 |  |
| other | 1.62 | 80% | 62% | 8% | 46% | 50% | 0.027 |  |
| percussion | 3.09 | 68% | 89% | 1% | 73% | 82% | 0.015 |  |
| strings | 2.01 | 96% | 81% | 5% | 85% | 92% | 0.014 |  |
| voices | 8.86 | 99% | 86% | 21% | 99% | 100% | 0.043 |  |
| woodwind | 0.66 | 36% | 88% | 2% | 8% | 10% | 0.009 |  |

### instrument

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accordion | 0.29 | 47% | 75% | 12% | 24% | 25% | 0.006 |  |
| acoustic-guitar | 1.54 | 7% | n/a | 0% | 0% | 0% | 0.021 |  |
| acoustic-piano | 3.51 | 75% | 98% | 0% | 0% | 1% | 0.036 |  |
| agogo-cowbell | 0.32 | 21% | 98% | 0% | 5% | 12% | 0.012 |  |
| backing-vocals | 2.19 | n/a | 80% | 0% | 13% | 14% | 0.007 |  |
| bongos | 0.63 | n/a | n/a | 0% | 0% | 0% | 0.026 |  |
| cajon | 0.7 | n/a | 53% | 0% | 1% | 1% | 0.005 |  |
| cello | 1.06 | 86% | 79% | 1% | 48% | 53% | 0.024 |  |
| choir | 0.95 | 32% | 27% | 5% | 0% | 0% | 0.031 |  |
| clapping | 0.56 | 29% | 71% | 0% | 37% | 60% | 0.015 |  |
| clarinet | 0.33 | 36% | 35% | 0% | 3% | 4% | 0.011 |  |
| congas | 0.92 | n/a | n/a | 0% | 0% | 0% | 0.008 |  |
| congregation-singing | 1.11 | n/a | 82% | 0% | 59% | 59% | 0.019 | yes |
| crowd | 0.04 | n/a | 84% | 0% | 16% | 20% | 0.0 |  |
| djembe | 0.43 | n/a | 54% | 0% | 50% | 66% | 0.013 |  |
| double-bass | 0.96 | 28% | 85% | 0% | 56% | 63% | 0.01 | yes |
| electric-bass | 3.67 | 100% | 78% | 0% | 7% | 10% | 0.027 |  |
| electric-guitar | 3.52 | n/a | 92% | 0% | 2% | 3% | 0.027 |  |
| electric-piano | 3.2 | 38% | 93% | 0% | 6% | 10% | 0.015 |  |
| electronic-kit | none | 0% | n/a | n/a | n/a | n/a |  |  |
| flugelhorn | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flute | 0.34 | 89% | n/a | 1% | 0% | 0% | 0.008 |  |
| gong | 0.05 | 0% | n/a | 0% | 0% | 0% | 0.001 |  |
| hand-drum | none | n/a | n/a | n/a | n/a | n/a |  |  |
| harmonica | 0.35 | 53% | 80% | 16% | 58% | 66% | 0.003 | yes |
| kit | 5.28 | 96% | 91% | 2% | 99% | 99% | 0.025 | yes |
| lead-vocal | 5.43 | 46% | 81% | 3% | 87% | 88% | 0.047 | yes |
| maracas | 0.58 | 10% | 97% | 0% | 76% | 91% | 0.004 | yes |
| organ | 4.25 | 97% | 96% | 7% | 29% | 44% | 0.047 |  |
| playback | 0.41 | n/a | 59% | 0% | 6% | 6% | 0.003 |  |
| saxophone | 0.37 | 27% | n/a | 0% | 0% | 0% | 0.009 |  |
| shaker | 0.49 | n/a | 74% | 0% | 34% | 56% | 0.012 |  |
| shekere | 0.41 | n/a | 94% | 0% | 66% | 70% | 0.012 | yes |
| speech | 1.69 | 88% | 79% | 69% | 90% | 91% | 0.046 |  |
| synth-bass | 2.19 | n/a | 53% | 0% | 5% | 7% | 0.014 |  |
| synth-lead | 1.57 | n/a | n/a | 0% | 0% | 0% | 0.027 |  |
| synth-pad | 1.49 | 0% | 68% | 0% | 1% | 3% | 0.021 |  |
| talking-drum | 0.35 | n/a | 53% | 0% | 0% | 1% | 0.013 |  |
| tambourine | 0.61 | 50% | 92% | 0% | 32% | 39% | 0.013 |  |
| trombone | 0.27 | 38% | 86% | 0% | 7% | 10% | 0.004 |  |
| trumpet | 0.33 | 70% | 81% | 1% | 2% | 4% | 0.004 |  |
| viola | 0.89 | n/a | 71% | 0% | 66% | 72% | 0.017 |  |
| violin | 0.91 | 91% | 71% | 7% | 46% | 54% | 0.014 |  |

### part

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| alto-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| announcements | none | n/a | n/a | n/a | n/a | n/a |  |  |
| crash | 0.26 | n/a | 59% | 0% | 7% | 11% | 0.007 |  |
| cymbals | none | n/a | n/a | n/a | n/a | n/a |  |  |
| drawbar-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| dundun | none | n/a | n/a | n/a | n/a | n/a |  |  |
| gangan | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-lead | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-rhythm | none | n/a | n/a | n/a | n/a | n/a |  |  |
| hi-hat | 0.56 | n/a | 90% | 0% | 61% | 63% | 0.016 | yes |
| kick | 0.52 | n/a | 91% | 0% | 53% | 62% | 0.015 | yes |
| pipe-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| prayer-speech | none | n/a | n/a | n/a | n/a | n/a |  |  |
| preaching | none | n/a | n/a | n/a | n/a | n/a |  |  |
| ride | none | n/a | n/a | n/a | n/a | n/a |  |  |
| snare | 0.53 | n/a | 91% | 0% | 60% | 72% | 0.016 | yes |
| tenor-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| toms | 0.12 | n/a | n/a | 0% | 0% | 0% | 0.007 |  |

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
