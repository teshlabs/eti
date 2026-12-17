# replay

Runs a recorded WAV through the real analysis pipeline, faster than real time, so the
engine can be checked without being in a church. Reads 16, 24 and 32-bit PCM and 32-bit
float WAV; stereo is averaged to mono.

    npm -w @eti/replay run make-test-wav -- test.wav   # 4 s of pink noise, a ring from 2 s
    npm -w @eti/replay run replay -- test.wav          # rings, guard problems, confidence
    npm -w @eti/replay run replay -- test.wav --blocks # raw level of every 10 ms block

## Regression check

`npm test` includes a regression over synthetic services (no false ring, rings caught
within a second, clipping reported with its time). When real recordings are present in
`.recordings/` (download them with `npm -w @eti/replay run fetch -- all`, see
docs/recordings.md) the same test also runs over them, using the label in the file name:
a `service` recording must produce no ring at all, a `ring-test` recording must produce
at least one. Without recordings that block is skipped; CI never needs the token.

## Replay lab: compare two versions of the engine on a recorded service

`lab` runs a recording through the whole advice chain (analysis, program gate, situation,
decision) and writes what Etí would have said, with when. The offset is the phone's
calibration in dB; moments come from a labels file (`[{ "from": 0, "to": 600, "moment": "worship" }]`)
or are left unknown.

    npm -w @eti/replay run lab -- run service.wav --offset 112 --out new.json
    npm -w @eti/replay run lab -- compare old.json new.json --wrong eti-thats-wrong.json
    npm -w @eti/replay run lab -- against main service.wav --offset 112 --wrong eti-thats-wrong.json

`against` measures another git ref in a throwaway worktree (only its engine; the lab code is
this checkout's) and prints what is said by both, what is no longer said, what is newly said,
the ring count of each, and, for every suggestion the volunteer marked "That's wrong" (the file
About > Share what was wrong exports), whether each version still says it within a minute.
