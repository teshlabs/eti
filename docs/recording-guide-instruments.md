# Recording guide: real church instruments, for the bench

This is how Daniel records his own church so Etí can be measured in a real room, and so the
simulated-church figures can be confirmed or corrected. Everything is recorded with consent: say what
the recording is for, say that it never leaves the device in the app, and keep a note of who agreed.
Never commit audio to the repository. Keep sessions in a private folder.

## What to record

1. **Each instrument alone, three ways.** For each instrument your church uses (voice, keys, each
   guitar, bass, each part of the kit, each percussion instrument, each horn), record 30 to 60 seconds
   played alone: (a) the multitrack channel, (b) the phone from where people sit, with the PA on
   and the room empty, (c) the same with people in the seats if you can. Play normally: a bar of the
   usual pattern, a held note, a loud and a soft passage. For the talking drum, include rising and
   falling tones, and play speech-like phrases.
2. **The full band.** Two or three real songs and a sermon, from the same seat, with the multitrack
   running.
3. **Different Sundays.** Another service, another day. The bench is only honest if its recordings
   come from more than one session, so the same instrument recording is never both learned from and
   tested on.

## How to record, step by step

1. Put the phone where a person sits, a third of the way back, at head height, not near a speaker.
2. On the XR18, connect the USB cable to a laptop and record all channels at 48 kHz, 24 bit, with a
   free recorder (Audacity or Reaper). One file per channel.
3. Start the phone recording first (Etí's Recordings screen, or any recorder at 48 kHz, 16 bit or more),
   then start the multitrack, then clap three times loudly at the desk so the two can be lined up if the
   automatic alignment fails.
4. Name each channel file so you know what it is: `ch01-lead-vocal.wav`, `ch05-kick.wav`.
5. When done, copy the folder to a computer. Do not upload audio anywhere except your private storage.

## Turning a session into labelled material

Write a `channels.json` that maps each file to an entry of the instrument list (the ids are in
`training/hierarchy.json`, generated from `packages/ml/src/instruments.ts`):

```json
{ "ch01-lead-vocal.wav": "lead-vocal", "ch05-kick.wav": "kick", "ch09-sax.wav": "saxophone" }
```

Then, from `training/`:

```
python scripts/session_to_bench.py ~/sessions/2026-12-20 --map channels.json --room ~/sessions/2026-12-20/room.wav --out bench-2026-12-20
```

It reads every channel, works out how much later the room recording started (or use `--offset`),
and writes `key.json`: for every half second, which instruments were sounding and how loud each was
against the mix. The multitrack knows the truth, so nothing is labelled by hand. Channels not in the
map (talkback, click) are ignored. Score it the same way as the simulated church:

```
python -m eti_training.measure ...   # class scores from the shipped model (see training/README.md)
npx tsx training/scripts/predict_rules.mjs scores.json > predictions.json
python scripts/score_bench.py bench-2026-12-20/key.json predictions.json --label "measured in a real church"
```

Every figure produced from these sessions is labelled "measured in a real church". Until one exists,
every published figure says "simulated church".

## What the multitrack cannot tell you

The levels in a real-church key are levels at the desk, before the room. They are marked
`source: multitrack`. The simulated church computes levels after the PA and room, so the two are not
directly comparable, and the table says which is which.
