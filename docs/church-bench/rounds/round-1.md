# Round 1 (r1-yamnet)

Ear: yamnet, head hidden 256, context 4 hops. Test 7.47 hours (56009 hops); train 34.8 h, validation 7.5 h.

### family

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| bass | 3.78 | 100% | 79% | 0% | 92% | 94% | 0.015 |  |
| drums | 3.35 | 84% | 80% | 2% | 98% | 99% | 0.027 |  |
| guitars | 3.02 | 18% | 78% | 0% | 88% | 89% | 0.016 |  |
| horns | 0.56 | 67% | n/a | 4% | 0% | 0% | 0.012 |  |
| keys | 6.94 | 98% | 93% | 3% | 100% | 100% | 0.005 |  |
| other | 0.87 | 80% | 73% | 6% | 21% | 25% | 0.012 |  |
| percussion | 1.97 | 78% | 82% | 1% | 74% | 81% | 0.022 |  |
| strings | 0.92 | 94% | 72% | 5% | 55% | 64% | 0.01 |  |
| voices | 5.07 | 96% | 77% | 15% | 98% | 99% | 0.045 |  |
| woodwind | 0.25 | 29% | n/a | 2% | 0% | 0% | 0.012 |  |

### instrument

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accordion | 0.06 | 27% | 58% | 11% | 6% | 7% | 0.005 |  |
| acoustic-guitar | 1.05 | 10% | 73% | 0% | 0% | 0% | 0.028 |  |
| acoustic-piano | 2.23 | 76% | 74% | 0% | 1% | 1% | 0.038 |  |
| agogo-cowbell | 0.32 | 25% | n/a | 0% | 0% | 0% | 0.021 |  |
| backing-vocals | 1.49 | n/a | 76% | 0% | 3% | 3% | 0.012 |  |
| bongos | 0.28 | n/a | n/a | 0% | 0% | 0% | 0.001 |  |
| cajon | 0.34 | n/a | n/a | 0% | 0% | 0% | 0.003 |  |
| cello | 0.52 | 86% | 69% | 1% | 8% | 10% | 0.023 |  |
| choir | 0.6 | 48% | 10% | 6% | 0% | 0% | 0.047 |  |
| clapping | 0.27 | 29% | 64% | 0% | 24% | 36% | 0.016 |  |
| clarinet | 0.13 | 53% | 75% | 1% | 1% | 1% | 0.007 |  |
| congas | 0.68 | n/a | 55% | 0% | 1% | 1% | 0.014 |  |
| congregation-singing | 0.46 | n/a | 74% | 0% | 34% | 35% | 0.02 |  |
| crowd | 0.01 | n/a | n/a | 0% | 0% | 0% | 0.0 |  |
| djembe | 0.43 | n/a | 68% | 0% | 33% | 44% | 0.008 |  |
| double-bass | 0.42 | 14% | n/a | 0% | 0% | 0% | 0.013 |  |
| electric-bass | 2.36 | 100% | 83% | 0% | 2% | 4% | 0.016 |  |
| electric-guitar | 2.13 | 0% | 75% | 0% | 1% | 1% | 0.024 |  |
| electric-piano | 1.96 | 75% | n/a | 0% | 0% | 0% | 0.039 |  |
| electronic-kit | none | 0% | n/a | n/a | n/a | n/a |  |  |
| flugelhorn | none | n/a | n/a | n/a | n/a | n/a |  |  |
| flute | 0.12 | 36% | n/a | 0% | 0% | 0% | 0.008 |  |
| gong | 0.02 | 0% | n/a | 0% | 0% | 0% | 0.001 |  |
| hand-drum | none | n/a | n/a | n/a | n/a | n/a |  |  |
| harmonica | 0.15 | 72% | 83% | 23% | 13% | 15% | 0.006 |  |
| kit | 3.35 | 84% | 80% | 2% | 99% | 99% | 0.027 | yes |
| lead-vocal | 3.51 | 48% | 74% | 3% | 85% | 86% | 0.039 |  |
| maracas | 0.27 | 9% | 79% | 0% | 37% | 55% | 0.015 |  |
| organ | 2.01 | 95% | 95% | 5% | 10% | 17% | 0.025 |  |
| playback | 0.41 | n/a | 87% | 0% | 2% | 2% | 0.003 |  |
| saxophone | 0.22 | 22% | n/a | 0% | 0% | 0% | 0.015 |  |
| shaker | 0.25 | n/a | 59% | 0% | 4% | 7% | 0.009 |  |
| shekere | 0.41 | n/a | n/a | 0% | 0% | 0% | 0.009 |  |
| speech | 0.54 | 79% | 36% | 74% | 95% | 96% | 0.127 |  |
| synth-bass | 1.42 | n/a | 57% | 0% | 0% | 0% | 0.02 |  |
| synth-lead | 1.04 | n/a | n/a | 0% | 0% | 0% | 0.029 |  |
| synth-pad | 1.11 | n/a | 21% | 0% | 0% | 0% | 0.021 |  |
| talking-drum | 0.35 | n/a | n/a | 0% | 0% | 0% | 0.02 |  |
| tambourine | 0.31 | 14% | n/a | 0% | 0% | 0% | 0.01 |  |
| trombone | 0.14 | 29% | n/a | 0% | 0% | 0% | 0.002 |  |
| trumpet | 0.2 | 83% | n/a | 2% | 0% | 0% | 0.006 |  |
| viola | 0.37 | n/a | 71% | 0% | 19% | 23% | 0.005 |  |
| violin | 0.41 | 94% | 70% | 7% | 32% | 38% | 0.008 |  |

### part

| Entry | Test hours | Precision before | Precision after | Recall before | Recall after | Recall within 6 dB, after | Calibration error | Named |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| alto-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| announcements | none | n/a | n/a | n/a | n/a | n/a |  |  |
| crash | 0.16 | n/a | 43% | 0% | 4% | 4% | 0.002 |  |
| cymbals | none | n/a | n/a | n/a | n/a | n/a |  |  |
| drawbar-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| dundun | none | n/a | n/a | n/a | n/a | n/a |  |  |
| gangan | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-lead | none | n/a | n/a | n/a | n/a | n/a |  |  |
| guitar-rhythm | none | n/a | n/a | n/a | n/a | n/a |  |  |
| hi-hat | 0.35 | n/a | 96% | 0% | 6% | 6% | 0.013 |  |
| kick | 0.32 | n/a | 98% | 0% | 7% | 12% | 0.011 |  |
| pipe-organ | none | n/a | n/a | n/a | n/a | n/a |  |  |
| prayer-speech | none | n/a | n/a | n/a | n/a | n/a |  |  |
| preaching | none | n/a | n/a | n/a | n/a | n/a |  |  |
| ride | none | n/a | n/a | n/a | n/a | n/a |  |  |
| snare | 0.32 | n/a | 95% | 0% | 8% | 13% | 0.012 |  |
| tenor-sax | none | n/a | n/a | n/a | n/a | n/a |  |  |
| toms | 0.07 | n/a | n/a | 0% | 0% | 0% | 0.003 |  |

## Confusion: the fifteen entries claimed wrongly most often

| Claimed | Wrong hops | Most often really playing |
| --- | --- | --- |
| voices | 11253 | kit (3626), acoustic-piano (2914), electric-bass (2603), playback (2422), electric-piano (2338) |
| lead-vocal | 7954 | choir (2764), kit (2655), electric-bass (2469), acoustic-piano (2284), organ (2181) |
| speech | 6934 | lead-vocal (3889), acoustic-piano (3317), synth-pad (1897), kit (1873), organ (1707) |
| bass | 6928 | acoustic-piano (2512), lead-vocal (2132), synth-pad (1919), organ (1766), electric-piano (1516) |
| kit | 6065 | acoustic-piano (2088), lead-vocal (1830), playback (1564), organ (1488), synth-pad (1362) |
| drums | 6046 | acoustic-piano (2127), lead-vocal (1835), playback (1547), organ (1489), synth-pad (1383) |
| guitars | 5785 | kit (3434), lead-vocal (2300), electric-bass (1914), acoustic-piano (1650), synth-bass (1511) |
| keys | 3992 | playback (3105), electric-guitar (336), clarinet (288), harmonica (256), kit (238) |
| percussion | 2376 | kit (2034), lead-vocal (1396), electric-guitar (1204), electric-bass (1017), synth-bass (883) |
| strings | 1457 | organ (774), acoustic-piano (378), lead-vocal (319), synth-pad (275), choir (266) |
| other | 522 | acoustic-piano (222), lead-vocal (209), kit (172), organ (156), electric-guitar (114) |
| djembe | 506 | kit (498), lead-vocal (442), electric-guitar (373), electric-bass (305), bongos (255) |
| violin | 422 | organ (242), viola (211), cello (205), acoustic-piano (130), double-bass (108) |
| congregation-singing | 414 | choir (329), acoustic-piano (198), organ (118), electric-piano (82), electric-bass (81) |
| clapping | 276 | lead-vocal (220), kit (203), acoustic-piano (145), backing-vocals (142), synth-bass (134) |
