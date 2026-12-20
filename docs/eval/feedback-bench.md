# Feedback detection on simulated loops

The detector after the feedback-accuracy change (20 Dec 2026), on the same 132 simulated runs (tools/replay/src/feedback-bench-cli.ts).

Rings: 48 runs, 44 rang plainly (the ring 10 dB over its level when the loop first could ring).
- Etí said ringing in 38 of 44 (86%).
- Time from Etí's alarm to the ring being plain to hear: median -1.40 s, worst -12.93 s (positive means before).
- Alarms before the loop could ring at all (impossible, so a false alarm in a ring run): 0.
- Pitch within a whole tone of the ring: 89%; within a semitone (the same graphic EQ slider or the next): 89%.
- The "building" warning came before the ring was plain in 2 of 44 (5%).

Safe: 84 runs, 56 minutes with the gain held 3 or 6 dB under the limit.
- Runs with any ringing alarm: 8 (flute at -6 dB, room 303; flute at -3 dB, room 303; flute at -6 dB, room 404; flute at -3 dB, room 404; flute at -6 dB, room 505; flute at -3 dB, room 505; flute at -6 dB, room 606; flute at -3 dB, room 606).
- Ringing frames: 329 of 33600.
- Runs with a "building" warning: 2 (flute).

| Set | Source | Room | Ramp or margin | Ring Hz | Audible s | Etí ringing s | Etí Hz | Building s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| rings | speech | 101 | fast | 1471 | 12.7 | 14.9 | 1468 | - |
| rings | speech | 101 | slow | 1471 | 36.0 | 37.7 | 1468 | - |
| rings | sung vowel | 101 | fast | 1471 | 13.8 | 15.1 | 1469 | - |
| rings | sung vowel | 101 | slow | 1471 | 39.1 | 39.0 | 1468 | - |
| rings | pad | 101 | fast | 1471 | 14.5 | 16.0 | 1666 | - |
| rings | pad | 101 | slow | 1471 | 31.8 | 38.4 | 1468 | 38.1 |
| rings | silence | 101 | fast | 1471 | 15.4 | 15.9 | 1469 | - |
| rings | silence | 101 | slow | 1471 | 39.5 | 40.3 | 1468 | - |
| safe | speech | 101 | -6 dB | - | - | - | - | - |
| safe | speech | 101 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 101 | -6 dB | - | - | - | - | - |
| safe | sung vowel | 101 | -3 dB | - | - | - | - | - |
| safe | organ | 101 | -6 dB | - | - | - | - | - |
| safe | organ | 101 | -3 dB | - | - | - | - | - |
| safe | pad | 101 | -6 dB | - | - | - | - | - |
| safe | pad | 101 | -3 dB | - | - | - | - | - |
| safe | piano | 101 | -6 dB | - | - | - | - | - |
| safe | piano | 101 | -3 dB | - | - | - | - | - |
| safe | flute | 101 | -6 dB | - | - | - | - | - |
| safe | flute | 101 | -3 dB | - | - | - | - | - |
| safe | test tone | 101 | -6 dB | - | - | - | - | - |
| safe | test tone | 101 | -3 dB | - | - | - | - | - |
| rings | speech | 202 | fast | 2039 | 11.9 | 16.9 | 2038 | - |
| rings | speech | 202 | slow | 2039 | 40.7 | 44.6 | 2038 | - |
| rings | sung vowel | 202 | fast | 2039 | 18.3 | 19.8 | 2038 | - |
| rings | sung vowel | 202 | slow | 2039 | 48.6 | 49.3 | 2038 | 49.0 |
| rings | pad | 202 | fast | 2039 | 18.9 | 18.8 | 2038 | - |
| rings | pad | 202 | slow | 2039 | 38.0 | 48.0 | 2038 | - |
| rings | silence | 202 | fast | 2039 | 18.3 | 19.0 | 2038 | - |
| rings | silence | 202 | slow | 2039 | 46.4 | 47.4 | 2038 | 47.1 |
| safe | speech | 202 | -6 dB | - | - | - | - | - |
| safe | speech | 202 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 202 | -6 dB | - | - | - | - | - |
| safe | sung vowel | 202 | -3 dB | - | - | - | - | - |
| safe | organ | 202 | -6 dB | - | - | - | - | - |
| safe | organ | 202 | -3 dB | - | - | - | - | - |
| safe | pad | 202 | -6 dB | - | - | - | - | - |
| safe | pad | 202 | -3 dB | - | - | - | - | - |
| safe | piano | 202 | -6 dB | - | - | - | - | - |
| safe | piano | 202 | -3 dB | - | - | - | - | - |
| safe | flute | 202 | -6 dB | - | - | - | - | - |
| safe | flute | 202 | -3 dB | - | - | - | - | - |
| safe | test tone | 202 | -6 dB | - | - | - | - | - |
| safe | test tone | 202 | -3 dB | - | - | - | - | - |
| rings | speech | 303 | fast | 193 | 11.3 | 17.1 | 193 | - |
| rings | speech | 303 | slow | 193 | 30.8 | 43.1 | 193 | 42.8 |
| rings | sung vowel | 303 | fast | 193 | 17.0 | 16.7 | 193 | - |
| rings | sung vowel | 303 | slow | 193 | 45.5 | 44.6 | 193 | 44.3 |
| rings | pad | 303 | fast | 1986 | 15.6 | 17.4 | 1985 | - |
| rings | pad | 303 | slow | 193 | 45.2 | 46.1 | 1985 | 45.8 |
| rings | silence | 303 | fast | 2402 | 17.6 | 18.2 | 2405 | - |
| rings | silence | 303 | slow | 2402 | 46.1 | 46.9 | 2405 | 46.6 |
| safe | speech | 303 | -6 dB | - | - | - | - | - |
| safe | speech | 303 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 303 | -6 dB | - | - | - | - | - |
| safe | sung vowel | 303 | -3 dB | - | - | - | - | - |
| safe | organ | 303 | -6 dB | - | - | - | - | - |
| safe | organ | 303 | -3 dB | - | - | - | - | - |
| safe | pad | 303 | -6 dB | - | - | - | - | - |
| safe | pad | 303 | -3 dB | - | - | - | - | - |
| safe | piano | 303 | -6 dB | - | - | - | - | - |
| safe | piano | 303 | -3 dB | - | - | - | - | - |
| safe | flute | 303 | -6 dB | - | - | 12.7 | 552 | 6.9 |
| safe | flute | 303 | -3 dB | - | - | 12.6 | 553 | 6.9 |
| safe | test tone | 303 | -6 dB | - | - | - | - | - |
| safe | test tone | 303 | -3 dB | - | - | - | - | - |
| rings | speech | 404 | fast | 2818 | 16.0 | 17.7 | 2815 | 17.4 |
| rings | speech | 404 | slow | 2818 | 32.8 | 45.7 | 2815 | 45.2 |
| rings | sung vowel | 404 | fast | 2813 | 20.2 | 21.3 | 2815 | - |
| rings | sung vowel | 404 | slow | - | - | - | - | - |
| rings | pad | 404 | fast | 2818 | 18.6 | 20.0 | 2815 | - |
| rings | pad | 404 | slow | - | - | - | - | - |
| rings | silence | 404 | fast | 2813 | 20.2 | 20.7 | 2815 | - |
| rings | silence | 404 | slow | - | - | - | - | - |
| safe | speech | 404 | -6 dB | - | - | - | - | - |
| safe | speech | 404 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 404 | -6 dB | - | - | - | - | - |
| safe | sung vowel | 404 | -3 dB | - | - | - | - | - |
| safe | organ | 404 | -6 dB | - | - | - | - | - |
| safe | organ | 404 | -3 dB | - | - | - | - | - |
| safe | pad | 404 | -6 dB | - | - | - | - | - |
| safe | pad | 404 | -3 dB | - | - | - | - | - |
| safe | piano | 404 | -6 dB | - | - | - | - | - |
| safe | piano | 404 | -3 dB | - | - | - | - | - |
| safe | flute | 404 | -6 dB | - | - | 15.8 | 588 | - |
| safe | flute | 404 | -3 dB | - | - | 15.8 | 589 | - |
| safe | test tone | 404 | -6 dB | - | - | - | - | - |
| safe | test tone | 404 | -3 dB | - | - | - | - | - |
| rings | speech | 505 | fast | 2355 | 15.5 | 16.7 | 2355 | - |
| rings | speech | 505 | slow | 3158 | 33.1 | 43.5 | 3155 | 43.2 |
| rings | sung vowel | 505 | fast | 3158 | 17.5 | 17.5 | 538 | 17.2 |
| rings | sung vowel | 505 | slow | 3158 | 45.5 | 47.0 | 3155 | - |
| rings | pad | 505 | fast | 2355 | 14.5 | 16.0 | 2355 | - |
| rings | pad | 505 | slow | 2355 | 34.0 | 43.2 | 2355 | 42.9 |
| rings | silence | 505 | fast | 3158 | 17.5 | 18.1 | 3155 | - |
| rings | silence | 505 | slow | 3158 | 45.5 | 46.0 | 3155 | - |
| safe | speech | 505 | -6 dB | - | - | - | - | - |
| safe | speech | 505 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 505 | -6 dB | - | - | - | - | - |
| safe | sung vowel | 505 | -3 dB | - | - | - | - | - |
| safe | organ | 505 | -6 dB | - | - | - | - | - |
| safe | organ | 505 | -3 dB | - | - | - | - | - |
| safe | pad | 505 | -6 dB | - | - | - | - | - |
| safe | pad | 505 | -3 dB | - | - | - | - | - |
| safe | piano | 505 | -6 dB | - | - | - | - | - |
| safe | piano | 505 | -3 dB | - | - | - | - | - |
| safe | flute | 505 | -6 dB | - | - | 12.5 | 799 | - |
| safe | flute | 505 | -3 dB | - | - | 12.5 | 799 | - |
| safe | test tone | 505 | -6 dB | - | - | - | - | - |
| safe | test tone | 505 | -3 dB | - | - | - | - | - |
| rings | speech | 606 | fast | 2051 | 18.3 | 20.9 | 2817 | 19.2 |
| rings | speech | 606 | slow | 2051 | 35.1 | - | - | - |
| rings | sung vowel | 606 | fast | 381 | 18.3 | - | - | - |
| rings | sung vowel | 606 | slow | 205 | 36.2 | - | - | - |
| rings | pad | 606 | fast | 2051 | 22.0 | - | - | - |
| rings | pad | 606 | slow | 557 | 31.1 | - | - | - |
| rings | silence | 606 | fast | 2051 | 23.9 | - | - | - |
| rings | silence | 606 | slow | - | - | - | - | - |
| safe | speech | 606 | -6 dB | - | - | - | - | - |
| safe | speech | 606 | -3 dB | - | - | - | - | - |
| safe | sung vowel | 606 | -6 dB | - | - | - | - | - |
| safe | sung vowel | 606 | -3 dB | - | - | - | - | - |
| safe | organ | 606 | -6 dB | - | - | - | - | - |
| safe | organ | 606 | -3 dB | - | - | - | - | - |
| safe | pad | 606 | -6 dB | - | - | - | - | - |
| safe | pad | 606 | -3 dB | - | - | - | - | - |
| safe | piano | 606 | -6 dB | - | - | - | - | - |
| safe | piano | 606 | -3 dB | - | - | - | - | - |
| safe | flute | 606 | -6 dB | - | - | 4.4 | 829 | - |
| safe | flute | 606 | -3 dB | - | - | 4.4 | 829 | - |
| safe | test tone | 606 | -6 dB | - | - | - | - | - |
| safe | test tone | 606 | -3 dB | - | - | - | - | - |
