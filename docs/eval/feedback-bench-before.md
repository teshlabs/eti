# Feedback detection on simulated loops

The detector on main before the feedback-accuracy change (20 Dec 2026), on the same 132 simulated runs (tools/replay/src/feedback-bench-cli.ts).

Rings: 48 runs, 44 rang plainly (the ring 10 dB over its level when the loop first could ring).
- Etí said ringing in 40 of 44 (91%).
- Time from Etí's alarm to the ring being plain to hear: median -0.43 s, worst -13.33 s (positive means before).
- Alarms before the loop could ring at all (impossible, so a false alarm in a ring run): 8.
- Pitch within a whole tone of the ring: 75%; within a semitone (the same graphic EQ slider or the next): 70%.
- The "building" warning came before the ring was plain in 15 of 44 (34%).

Safe: 84 runs, 56 minutes with the gain held 3 or 6 dB under the limit.
- Runs with any ringing alarm: 29 (pad at -6 dB, room 101; pad at -3 dB, room 101; flute at -6 dB, room 101; flute at -3 dB, room 101; pad at -3 dB, room 202; flute at -6 dB, room 202; flute at -3 dB, room 202; pad at -6 dB, room 303; pad at -3 dB, room 303; flute at -6 dB, room 303; flute at -3 dB, room 303; pad at -6 dB, room 404; pad at -3 dB, room 404; flute at -6 dB, room 404; flute at -3 dB, room 404; test tone at -6 dB, room 404; test tone at -3 dB, room 404; organ at -6 dB, room 505; organ at -3 dB, room 505; pad at -6 dB, room 505; pad at -3 dB, room 505; flute at -6 dB, room 505; flute at -3 dB, room 505; pad at -6 dB, room 606; pad at -3 dB, room 606; flute at -6 dB, room 606; flute at -3 dB, room 606; test tone at -6 dB, room 606; test tone at -3 dB, room 606).
- Ringing frames: 3934 of 33600.

| Set | Source | Room | Ramp or margin | Ring Hz | Audible s | Etí ringing s | Etí Hz | Building s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| rings | speech | 101 | fast | 1471 | 12.7 | 15.2 | 1468 | - |
| rings | speech | 101 | slow | 1471 | 36.0 | 36.9 | 1468 | - |
| rings | sung vowel | 101 | fast | 1471 | 13.8 | 15.0 | 1468 | - |
| rings | sung vowel | 101 | slow | 1471 | 39.1 | 40.9 | 1468 | 29.6 |
| rings | pad | 101 | fast | 1471 | 14.5 | 3.9 | 1633 | 5.7 |
| rings | pad | 101 | slow | 1471 | 31.8 | 3.9 | 1633 | 5.7 |
| rings | silence | 101 | fast | 1471 | 15.4 | 15.8 | 1469 | - |
| rings | silence | 101 | slow | 1471 | 39.5 | 40.0 | 1469 | - |
| safe | speech | 101 | -6 dB | - | - | - | - | - |
| safe | speech | 101 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 101 | -6 dB | - | - | - | - | 29.9 |
| safe | sung vowel | 101 | -3 dB | - | - | - | - | 38.9 |
| safe | organ | 101 | -6 dB | - | - | - | - | - |
| safe | organ | 101 | -3 dB | - | - | - | - | - |
| safe | pad | 101 | -6 dB | - | - | 3.9 | 1633 | 5.7 |
| safe | pad | 101 | -3 dB | - | - | 3.8 | 1634 | 5.7 |
| safe | piano | 101 | -6 dB | - | - | - | - | - |
| safe | piano | 101 | -3 dB | - | - | - | - | - |
| safe | flute | 101 | -6 dB | - | - | 6.8 | 822 | 0.7 |
| safe | flute | 101 | -3 dB | - | - | 0.7 | 797 | 10.6 |
| safe | test tone | 101 | -6 dB | - | - | - | - | 0.7 |
| safe | test tone | 101 | -3 dB | - | - | - | - | 0.7 |
| rings | speech | 202 | fast | 2039 | 11.9 | 17.3 | 2038 | - |
| rings | speech | 202 | slow | 2039 | 40.7 | 44.1 | 2038 | - |
| rings | sung vowel | 202 | fast | 2039 | 18.3 | 19.3 | 2038 | - |
| rings | sung vowel | 202 | slow | 2039 | 48.6 | 48.9 | 2038 | 22.6 |
| rings | pad | 202 | fast | 2039 | 18.9 | 10.1 | 2914 | 4.1 |
| rings | pad | 202 | slow | 2039 | 38.0 | 10.0 | 2911 | 4.1 |
| rings | silence | 202 | fast | 2039 | 18.3 | 18.7 | 2038 | - |
| rings | silence | 202 | slow | 2039 | 46.4 | 46.8 | 2038 | - |
| safe | speech | 202 | -6 dB | - | - | - | - | - |
| safe | speech | 202 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 202 | -6 dB | - | - | - | - | 22.8 |
| safe | sung vowel | 202 | -3 dB | - | - | - | - | 22.6 |
| safe | organ | 202 | -6 dB | - | - | - | - | - |
| safe | organ | 202 | -3 dB | - | - | - | - | - |
| safe | pad | 202 | -6 dB | - | - | - | - | 4.1 |
| safe | pad | 202 | -3 dB | - | - | 4.1 | 1297 | 26.8 |
| safe | piano | 202 | -6 dB | - | - | - | - | - |
| safe | piano | 202 | -3 dB | - | - | - | - | - |
| safe | flute | 202 | -6 dB | - | - | 6.7 | 911 | 0.7 |
| safe | flute | 202 | -3 dB | - | - | 6.7 | 911 | 0.7 |
| safe | test tone | 202 | -6 dB | - | - | - | - | 0.6 |
| safe | test tone | 202 | -3 dB | - | - | - | - | 0.6 |
| rings | speech | 303 | fast | 193 | 11.3 | 16.8 | 193 | 21.0 |
| rings | speech | 303 | slow | 193 | 30.8 | 43.9 | 193 | - |
| rings | sung vowel | 303 | fast | 193 | 17.0 | 16.5 | 193 | 14.6 |
| rings | sung vowel | 303 | slow | 193 | 45.5 | 44.1 | 193 | 41.9 |
| rings | pad | 303 | fast | 1986 | 15.6 | 13.0 | 3470 | 1.3 |
| rings | pad | 303 | slow | 193 | 45.2 | 13.0 | 3471 | 1.3 |
| rings | silence | 303 | fast | 2402 | 17.6 | 18.0 | 2404 | - |
| rings | silence | 303 | slow | 2402 | 46.1 | 46.3 | 2405 | - |
| safe | speech | 303 | -6 dB | - | - | - | - | - |
| safe | speech | 303 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 303 | -6 dB | - | - | - | - | - |
| safe | sung vowel | 303 | -3 dB | - | - | - | - | - |
| safe | organ | 303 | -6 dB | - | - | - | - | - |
| safe | organ | 303 | -3 dB | - | - | - | - | - |
| safe | pad | 303 | -6 dB | - | - | 13.0 | 3471 | 1.3 |
| safe | pad | 303 | -3 dB | - | - | 13.0 | 3471 | 1.3 |
| safe | piano | 303 | -6 dB | - | - | - | - | - |
| safe | piano | 303 | -3 dB | - | - | - | - | - |
| safe | flute | 303 | -6 dB | - | - | 0.9 | 1123 | 13.2 |
| safe | flute | 303 | -3 dB | - | - | 0.8 | 1122 | 13.2 |
| safe | test tone | 303 | -6 dB | - | - | - | - | 0.8 |
| safe | test tone | 303 | -3 dB | - | - | - | - | 0.8 |
| rings | speech | 404 | fast | 2818 | 16.0 | 17.4 | 2815 | - |
| rings | speech | 404 | slow | 2818 | 32.8 | 46.1 | 2815 | - |
| rings | sung vowel | 404 | fast | 2813 | 20.2 | 22.3 | 2815 | 8.3 |
| rings | sung vowel | 404 | slow | - | - | - | - | 9.1 |
| rings | pad | 404 | fast | 2818 | 18.6 | 19.8 | 2815 | - |
| rings | pad | 404 | slow | - | - | 40.0 | 2311 | 19.5 |
| rings | silence | 404 | fast | 2813 | 20.2 | 20.4 | 2815 | - |
| rings | silence | 404 | slow | - | - | - | - | - |
| safe | speech | 404 | -6 dB | - | - | - | - | - |
| safe | speech | 404 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 404 | -6 dB | - | - | - | - | - |
| safe | sung vowel | 404 | -3 dB | - | - | - | - | 38.0 |
| safe | organ | 404 | -6 dB | - | - | - | - | - |
| safe | organ | 404 | -3 dB | - | - | - | - | - |
| safe | pad | 404 | -6 dB | - | - | 39.9 | 2314 | - |
| safe | pad | 404 | -3 dB | - | - | 39.9 | 2313 | 19.5 |
| safe | piano | 404 | -6 dB | - | - | - | - | - |
| safe | piano | 404 | -3 dB | - | - | - | - | - |
| safe | flute | 404 | -6 dB | - | - | 0.7 | 1116 | 4.1 |
| safe | flute | 404 | -3 dB | - | - | 0.7 | 1115 | 4.1 |
| safe | test tone | 404 | -6 dB | - | - | 1.0 | 1000 | - |
| safe | test tone | 404 | -3 dB | - | - | 1.0 | 1000 | - |
| rings | speech | 505 | fast | 2355 | 15.5 | 15.5 | 539 | - |
| rings | speech | 505 | slow | 3158 | 33.1 | 41.6 | 3155 | - |
| rings | sung vowel | 505 | fast | 3158 | 17.5 | 18.4 | 538 | - |
| rings | sung vowel | 505 | slow | 3158 | 45.5 | 46.8 | 3155 | - |
| rings | pad | 505 | fast | 2355 | 14.5 | 5.3 | 2752 | - |
| rings | pad | 505 | slow | 2355 | 34.0 | 5.3 | 2753 | 13.2 |
| rings | silence | 505 | fast | 3158 | 17.5 | 17.9 | 3155 | - |
| rings | silence | 505 | slow | 3158 | 45.5 | 45.7 | 3155 | - |
| safe | speech | 505 | -6 dB | - | - | - | - | - |
| safe | speech | 505 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 505 | -6 dB | - | - | - | - | - |
| safe | sung vowel | 505 | -3 dB | - | - | - | - | - |
| safe | organ | 505 | -6 dB | - | - | 26.3 | 3520 | - |
| safe | organ | 505 | -3 dB | - | - | 26.3 | 3520 | - |
| safe | pad | 505 | -6 dB | - | - | 5.3 | 2753 | 13.1 |
| safe | pad | 505 | -3 dB | - | - | 4.2 | 2593 | 4.0 |
| safe | piano | 505 | -6 dB | - | - | - | - | - |
| safe | piano | 505 | -3 dB | - | - | - | - | - |
| safe | flute | 505 | -6 dB | - | - | 0.6 | 1119 | 4.5 |
| safe | flute | 505 | -3 dB | - | - | 0.6 | 1119 | 4.4 |
| safe | test tone | 505 | -6 dB | - | - | - | - | 0.7 |
| safe | test tone | 505 | -3 dB | - | - | - | - | 0.7 |
| rings | speech | 606 | fast | 2051 | 18.3 | 19.2 | 2050 | - |
| rings | speech | 606 | slow | 2051 | 35.1 | - | - | - |
| rings | sung vowel | 606 | fast | 381 | 18.3 | - | - | 23.9 |
| rings | sung vowel | 606 | slow | 205 | 36.2 | - | - | 22.6 |
| rings | pad | 606 | fast | 2051 | 22.0 | 22.7 | 2919 | 2.7 |
| rings | pad | 606 | slow | 557 | 31.1 | 20.8 | 1296 | 2.7 |
| rings | silence | 606 | fast | 2051 | 23.9 | - | - | - |
| rings | silence | 606 | slow | - | - | - | - | - |
| safe | speech | 606 | -6 dB | - | - | - | - | - |
| safe | speech | 606 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 606 | -6 dB | - | - | - | - | 22.8 |
| safe | sung vowel | 606 | -3 dB | - | - | - | - | 22.6 |
| safe | organ | 606 | -6 dB | - | - | - | - | 23.8 |
| safe | organ | 606 | -3 dB | - | - | - | - | 24.1 |
| safe | pad | 606 | -6 dB | - | - | 21.0 | 1296 | 2.7 |
| safe | pad | 606 | -3 dB | - | - | 21.0 | 1296 | 2.7 |
| safe | piano | 606 | -6 dB | - | - | - | - | - |
| safe | piano | 606 | -3 dB | - | - | - | - | - |
| safe | flute | 606 | -6 dB | - | - | 9.8 | 693 | 2.9 |
| safe | flute | 606 | -3 dB | - | - | 9.8 | 693 | 2.4 |
| safe | test tone | 606 | -6 dB | - | - | 0.9 | 1000 | 0.8 |
| safe | test tone | 606 | -3 dB | - | - | 0.9 | 1000 | 0.8 |
