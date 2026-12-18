# Room noise: no instrument where none plays

## What happened

Dec 18, 5:05 am, Lagos. A quiet room: no fan, no lights, no traffic, a small petrol generator in
the next building. The Live screen said "Waiting for the music" and, under What Etí hears, "Keys 99%",
held for minutes. Because the program gate opens on the recogniser alone when no quiet floor is known
yet, that claim also opened it, so the voice and low-end readings showed verdicts on room noise.

## Root cause

Two faults, either one enough to give the screenshot.

1. **The round 3 head's keys output carries no information.** On Etí Church Bench every test
   recording had keys in it, so the head learned to say keys whatever it hears. The bench table
   reported 100% precision and 100% recall for it, which only restated that every clip had keys.
   Measured with the shipped heads (median per recording): keys 0.99 to 1.00 on digital silence,
   room tone, a generator, a fan, a solo trumpet, a string orchestra and plain speech, on both ears.
2. **Nothing checked whether there was music at all.** The heads were trained only on music, so on
   silence, noise or speech their outputs are meaningless, and every frame went straight to them.

## The fix

- `packages/ml/src/activity.ts`, the room check. YAMNet's own scores for music, instruments and
  singing, for speech and for silence, averaged over about two seconds with separate on and off
  bars, decide music, speech, room noise or silence. With room noise or silence nothing is named;
  with speech only voices can be. The frame carries the answer as `heard`, and the Live screen says
  "Room noise". `roomGate: false` gives the reading exactly as before.
- `packages/ml/src/live-fusion.ts`, `HEAD_NEEDS_SUPPORT`. Keys stands only when a keys instrument
  passes its own threshold, or YAMNet's keyboard classes reach the rules' bar in the last 1.5 s.
- `packages/engine/src/program-gate.ts`. A room check of room noise or silence keeps the program
  gate closed, so a claim the tracker still holds cannot open it.
- `createFusedReader` no longer shows one id twice after holding a deeper claim back to its family
  (it showed "Keys" twice: 101% in the counts below).

## Measured before and after

Run with `npx tsx tools/replay/src/hears-cli.ts <mn10|yamnet> out.json <noise> <music> <speech>`:
the shipped models, heads and calibration, fed in 2048-sample blocks at 48 kHz as the audio tap does,
judged from the third second. A claim is any instrument or voice in `playing`.

| Set | Frames with a claim, before | After |
| --- | --- | --- |
| 11 synthetic quiet rooms (silence, room tone at -70 to -50 dBFS, generators at -55 to -30 dBFS, mains hum, fan) | 100% (both ears) | 0% (both ears) |
| 21 kinds of everyday noise, 6 ESC-50 clips each | 100% yamnet, 99.6% mn10 | 0.4% (both; all of it "Speech" or "Voices" on breathing, no instrument) |
| 3 LibriSpeech readings: an instrument named over speech | 100% (both) | 0% (both); speech is still named |
| 9 music recordings: something other than keys named | 60.9% mn10, 59.7% yamnet (gate off) | 60.1% mn10, 59.5% yamnet |
| The same music 20 dB down | 59.8% mn10, 53.7% yamnet (gate off) | 57.4% mn10, 53.7% yamnet |
| Music frames the room check called music | n/a | 98.9% at full level, 97.1% 20 dB down |

"Any claim" on music fell from 100% to 65% (mn10) and 71% (yamnet), because keys is no longer claimed
on every frame. Keys is now named on the two recordings with clear piano or keyboard (ragtime 63%,
Vibe Ace 32%) and no longer on the solo trumpet, the string orchestra or speech.

Not verified: real church recordings with keys under a full band, where YAMNet's keyboard classes may
be weaker than on these recordings. Keys recall there needs a retrained head (bench clips without keys)
or Daniel's ears on a Sunday.

## Data and licences (evaluation only, not in the repo)

- ESC-50 (Piczak 2015), 126 clips from 21 classes, CC BY-NC 3.0: evaluation only.
- LibriSpeech 5703-47212-0000, 3436-172162-0000, 198-209-0000, CC BY 4.0.
- librosa example recordings: Kevin MacLeod "Vibe Ace" and "Dance of the Sugar Plum Fairy",
  Karissa Hobbs "Let's Go Fishin'", sorohanro "solo-trumpet-06" (CC BY 3.0); Brahms Hungarian Dance 5
  (public domain); admiralbob77 "Choice - Drum-bass", setuniman "sweet waltz", lena-orsa "pistachio
  ice cream ragtime" (CC BY-NC); ChoraleBricks "drese" (licence not stated, evaluation only).
- Synthetic rooms: `tools/replay/src/room-noise.ts`, made here.
