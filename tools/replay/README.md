# replay

Runs a recorded WAV through the engine in 10 ms blocks, faster than real time, so the
engine can be tested without being in a church. Reads 16, 24 and 32-bit PCM and 32-bit
float WAV; stereo is averaged to mono.

    npm -w @eti/replay run make-test-wav -- test.wav   # 4 s of pink noise, a ring from 2 s
    npm -w @eti/replay run replay -- test.wav          # one line per block, then a summary
    npm -w @eti/replay run replay -- test.wav --quiet  # summary only

The engine is a placeholder that reports level; the real layers replace it in Phase 1.
