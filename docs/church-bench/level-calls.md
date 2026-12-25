# What the level reader may say

The level reader is a small head on the ear's own network. For this round it was trained again on 28,000
rendered scenes with known levels, on the ear the app already ships, so the instrument names are bit for
bit what they were (training/scripts/level_on_ear.py).

A call is made only above a line in whole-ear.json. Each line is chosen on held-out Slakh scenes and must
hold on real songs (MUSDB18 previews, moved and boosted by known amounts, heard through a simulated
church): at least 85% of calls right (training/scripts/level_calls.py).

| Call | Held-out scenes: right | Real songs: right | Real songs: calls |
| --- | --- | --- | --- |
| Singer is buried | 85% (catches 71%) | 90% (catches 48%) | 97 |
| Which part makes it muddy | 86% | 94% | 18 |
| Which part makes it boxy | 88% | 98% | 178 |
| Which part makes it harsh | 86% | 96% | 438 |

The buried line was chosen on the scenes and half the real songs; its real figures are the other half. The
earlier reader on the same songs: buried 89% right, catching 42%.

Read the real-song figures with care. Almost every muddy, boxy or harsh call there names the voice, the
stem those songs can check best. On the scenes only the voice (and the guitar, for boxy) was reliable
enough to be named, so keys, bass and drums are never blamed.

## Not achieved

"This instrument is too loud" or "too low" does not reach the bar. Tried: more than 3 or 6 dB over the
singer, and more than 2 or 4 dB over every other part, for drums, bass, guitar and keys. The best was 53%
right. The reader's level error for a single instrument is several dB, so no line can fix it. The call for
it stays silent (overVoiceDb is empty).
