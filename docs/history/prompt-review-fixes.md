# Review fixes for the rework (PRs #32 to #38)

Written 11 December 2026, after a line-by-line review of the seven rework PRs. Daniel pastes
one line that points here. Read the whole file before touching code.

Nothing in the rework is merged yet. The review found:
- one CI failure on every PR;
- four faults that would give a volunteer wrong or confusing advice during a service;
- weak spots in balance, clarity, mixer data and the design.

Every item below gives:
- **Cause:** what is wrong, at file level.
- **Exact change:** what to do about it.
- **Proof:** the test that would have caught it.

Do exactly what each item says. Where an item leaves a detail open, take the choice that
is safest for the volunteer and write it in the PR description.

## 0. Rules for this round

These come from what went wrong last round.

1. **You may only say "green" when GitHub says so.** The last report said everything was
   green; GitHub's "training" check failed on all seven PRs because the Python tests were
   never run.
   - Before each push, run exactly what `.github/workflows/ci.yml` runs:
     - `npm run check`
     - `npm run eval`
     - `cd training && python -m unittest discover -s tests -t .` (with numpy, onnx and
       onnxruntime installed)
   - Add a root script `ci:local` to `package.json` that runs all three in that order and
     stops at the first failure.
   - After each push, read the check runs from GitHub's REST API (GraphQL is not
     available): `gh api repos/teshlabs/eti/commits/<sha>/check-runs`. Wait until every
     run has finished.
   - In the final report, give every PR's real check results from GitHub, word for word.
     Do not describe them.
2. **Every audio-behaviour fix gets a test that fails on the code before the fix.** Run it
   on the old code, see it fail, then fix. Say so in the commit message.
3. **Golden sentences are not proof of correct advice.** A golden test only locks in what
   the code says today. Next to each golden test, add an assertion of the audio rule
   behind it, for example "the band used is within one octave of the problem frequency".
4. **Do not invent figures.** A mixer figure, a threshold or a target either comes from a
   source you can cite, or it is marked provisional with a `todo`. No exceptions.
5. **Synthetic tests must not be circular.** Test data for any estimator must not be
   generated from the same simplified model the estimator assumes (see item 6).
6. **Delivery:**
   - The CI fix (item 1) goes on `rework/1-behaviour`. Then merge it up the stack with
     plain merge commits, never a rebase or a force push: `rework/1` into `rework/2`,
     `rework/2` into `rework/3`, and so on up to `rework/7`. Push each branch.
   - Everything else goes in three new stacked PRs on top of `rework/7-clarity`, in this
     order:
     - `rework/8-advice-correctness`: items 2, 3, 4, 5, 9, 10
     - `rework/9-balance-and-clarity`: items 6, 7
     - `rework/10-design-polish`: item 8
   - One idea per commit. Commits are authored as Daniel Omotesho
     <250134637+danielomoteshohacks@users.noreply.github.com>. No emojis anywhere.
7. **Questions.** Daniel answered the "Rework questions" (section 11). Do not ask new
   questions this round. Where something is unclear, take the safest choice and say so in
   the PR.

## Item 1. CI: the training labels still say sermon and announcements

**Cause.** PR 1 merged sermon and announcements into one Speaking moment in
`packages/ml/src/interim.ts`. The Python mirror, `training/eti_training/labels.py`, still
lists `sermon` and `announcements`. `training/tests/test_pipeline.py`
(`test_label_sets_match_the_app`) compares the two and fails.

**Exact change.**
- In `training/eti_training/labels.py`, make `MOMENTS` exactly the app's list, in the app's
  order. The file says the app indexes by position, so order matters. Read the order from
  `interim.ts`; do not retype it from memory.
- Label tables saved by the labelling page before PR 1 may contain `sermon` or
  `announcements`. In the dataset reader (`training/eti_training/dataset.py` or wherever
  `read_table` lives), map both to `speaking` when reading. Use the same mapping in the
  web labelling page (`apps/web/src/lib/labels.ts`) when it loads old rows.
- In `training/tests/test_pipeline.py`, change the fixtures that use `sermon` to
  `speaking`. Add one test that reads an old table containing `sermon` and
  `announcements` and gets `speaking` for both.
- In `training/scripts/make_notebooks.py`, change the text "prayer with sermon" to
  "prayer with speaking".
- Search the whole repository for `sermon` and `announcements`:
  `git grep -n -i "sermon\|announcements"`. What may stay:
  - read-time mappings of old saved data;
  - the eval situation titles, if you also update them (item 9);
  - plain English in docs.

  Everything else is fixed.

- **Cache files.** Nine Python cache files (`__pycache__/*.pyc`) are committed in
  `training/`, and any test run changes them. Remove them from git with
  `git rm -r --cached` on each `__pycache__` folder, and add `__pycache__/` and `*.pyc`
  to `.gitignore`.

**Proof.** The training CI job passes on every PR in the stack, and `git status` stays
clean after running the training tests.

## Item 2. Wrong EQ band on simple desks

**Cause.** `pickEqBand` in `packages/mixers/src/knob.ts` returns the nearest band however
far away it is. `checkFix` in `packages/knowledge/src/sentence.ts` then marks the fix
available, with fixability 0.45, even two octaves away.

Result: on a Yamaha MG, Mackie ProFX or Xenyx, a boxy voice at 500 Hz is "fixed" with the
MID knob at 2.5 kHz. Cutting 2.5 kHz on the main voice removes the consonants and makes
the sermon harder to follow. The same happens to keys mud at 300 Hz, which goes to a
100 Hz LOW shelf with almost no effect there. Keys at 800 Hz go to the 2.5 kHz MID.
`packages/knowledge/src/golden.test.ts` currently locks these wrong answers in.

**Exact change.**

1. **A reach rule.** Add a function `bandReach(band, hz)` in `packages/mixers/src/knob.ts`
   that returns either `{ reachable: false }` or `{ reachable: true, fixability }`. Use
   these rules, with distance measured in octaves as `|log2(hz / f)|`:
   - **Sweep band** (any shape) from minHz to maxHz:
     - hz inside the range: reachable, fixability 1.0;
     - outside by at most 1/3 octave: reachable, fixability 0.8;
     - otherwise: not reachable.
   - **Fixed bell** at f:
     - at most 0.5 octave away: reachable, fixability 0.85;
     - at most 1 octave away: reachable, fixability 0.6;
     - otherwise: not reachable.
   - **Fixed low shelf** with corner fc:
     - hz at or below fc: reachable, fixability 0.85;
     - hz up to half an octave above fc (hz <= fc * 1.414): reachable, fixability 0.6;
     - otherwise: not reachable.
   - **Fixed high shelf** with corner fc:
     - hz at or above fc: reachable, fixability 0.85;
     - hz down to half an octave below fc (hz >= fc / 1.414): reachable, fixability 0.6;
     - otherwise: not reachable.

   Comment the reason in the code. A 3-band desk's bell or shelf at 15 dB of range acts
   over roughly an octave. Beyond that, the move changes the wrong sound and barely
   touches the right one.
2. **Pick the best reachable band.** `pickEqBand` returns the reachable band with the
   highest fixability. Break ties with the smaller octave distance. If none is reachable,
   it returns `null`.
   - Update every caller.
   - `checkFix` for `channel.eq` returns
     `{ available: false, fixability: 0, reason: "No knob on this channel reaches <hz>" }`
     when the pick is `null`.
   - The engine already moves on to the next fix in the problem's list when a fix is not
     available. Confirm this with a test.
3. **A voice-clarity guard,** as a second line of defence. In `checkFix`, for any
   `channel.eq` cut on a voice-role channel (main voice, backing voices, choir), reject
   the fix when both of these hold:
   - the chosen band acts on 1 to 4 kHz (a sweep band set there, a fixed bell between
     1 and 4 kHz, or a high shelf with its corner below 4 kHz);
   - the problem's frequency is below 1 kHz.

   This must never happen, whatever the profile data says.
4. **Strips, not just desks.** Analog desks have different EQ on mono and stereo channels.
   The Yamaha MG10XU has a MID knob only on channels 1 to 4; the stereo channels have
   HIGH and LOW only. On the larger MG models, the mono MID sweeps from 250 Hz to 5 kHz,
   while the stereo MID is fixed at 2.5 kHz. A keyboard is often on a stereo channel.
   - Add `strips` to the profile schema (version 3): a list of
     `{ id, name, channels: [from, to] | "any", bands: EqBand[] }`. Keep `channelEq` as
     the fallback for unknown channels.
   - The channel map (`apps/web/src/lib/mixer-setup.ts` and the Mixer screen) stores each
     channel's number, as it does now. The strip comes from the number range.
   - When the model's strip layout is unknown (no `strips`), use only the bands every
     strip on that family is known to have. For a 3-band analog family whose stereo
     strips may lack the MID, that means LOW and HIGH only, and the MID needs a known
     mono channel.
   - Fill `strips` for the models in item 10 where the source gives them.
5. **Fallbacks so no problem is left with nothing.** In
   `packages/knowledge/problems/boxy-mids.yaml`, the cause `voice-mic-boxy` has only one
   fix, a channel EQ cut at 500 Hz. Add, in this order after it:
   - `{ control: main.geq, action: cut, freq_hz: 500, amount_db: 2 }`, used only if the
     setup has a graphic EQ;
   - `{ control: physical.mic_technique, action: move_away, hint: "Hold the mic a little further from the mouth. Too close makes a voice boxy." }`

   Then audit every problem YAML. For each cause whose fixes are all `channel.eq`, add a
   sensible non-EQ fallback (a fader, a graphic EQ, a technique hint), or document in the
   YAML why none exists. If no fix is available for a problem on this desk, the engine
   shows the problem on its tile and in Learn ("Your mixer has no knob for this sound")
   and offers no card. Test that.
6. **Golden tests.** Change the expectations to the correct advice, and add the rule
   assertions:
   - **Yamaha MG and Mackie ProFX, `lowmid-buildup` / `keys-lowmid`:** the EQ fix is
     unreachable, so the answer is the fader. Expect "Reduce the keyboard a little." and
     the where line "Channel 3, Keyboard: the fader."
   - **Same desks, `keys-covering-vocals` / `keys-too-loud` (800 Hz):** the fader.
   - **Same desks, `boxy-mids` / `voice-mic-boxy`:**
     - with `gear.geq` true: the main graphic EQ at 500 Hz;
     - with it false: the mic-technique hint.
     - Never the MID knob.
   - **`harsh-upper-mids` / `vocal-harsh` (3 kHz):** the MID at 2.5 kHz is 0.26 octave
     away, so it stays the MID knob.
   - **XR18:** unchanged. It has sweep bands that cover every frequency.
   - **Every golden row:** also assert `bandReach(...).reachable === true` for the band
     named, and that the voice guard holds.

**Proof.**
- A unit test for every branch of `bandReach`.
- A unit test that `pickEqBand` returns `null` for 500 Hz on the MG profile.
- A test that the MG `boxy-mids` advice never contains "MID".
- A property test: across all 30 profiles and the frequencies 100, 200, 300, 500, 800,
  1250, 2000, 3150, 5000 and 8000 Hz, any band chosen is reachable under the rule.

## Item 3. Monitor sends do not work on any digital desk

**Cause.** In PR 3, digital profiles list their sends with `kind: "bus"` (XR18, X32, WING,
Qu, SQ, CQ, TF, DM3, LS9, CL, StudioLive, Si, Ui, generic digital). Two places only accept
`kind === "aux"`:
- `checkFix` (`case "channel.monitor_send"`), which returns "No aux send on this mixer";
- the where line near `const aux = profile.sends.find((s) => s.kind === "aux")`.

So on Daniel's own XR18, monitor feedback can never get "turn the monitor send down". The
engine falls back to "move the mic". That is why eval situation e43 differs.

**Exact change.**
- Add one helper in `packages/mixers`, `monitorSends(profile)`, that returns sends whose
  kind is `aux` or `bus`. Never `fx`.
- Use it in `checkFix` and in the where line. Grep for any other `kind === "aux"` and
  replace it the same way.
- The Mixer screen's "Around the mixer" section asks which bus or aux feeds the stage
  monitors: one picker per stage monitor counted in Setup, defaulting to Bus 1 or Aux 1
  upward. Store it in the mixer record as `monitorFeeds: Array<{ monitor: string; send: string }>`.
  This is a new IndexedDB migration with a test that opens old records.
- The where line uses that mapping: "Channel 1, Main voice: the send to Bus 1 (Monitor
  1)". On an analog desk: "Channel 1, Main voice: the AUX 1 knob (the monitor send)".
  Without a mapping: "Channel 1, Main voice: the send to the stage monitor".
- **The sub, the same way.** The Mixer screen asks where the sub gets its sound:
  - its own bus (which one);
  - the main output;
  - a level knob on its own amplifier or speaker.

  Store `subFeed`. The `sub.level` where line uses it: "Bus 6 (Sub): the fader", "The
  level knob on the sub itself", or, when the sub runs from the main output, "Your sub has
  no separate level; use the graphic EQ low bands". In that last case `sub.level` is not
  available and the next fix is used. Replace the vague "The send or bus that feeds the
  sub."
- `checkFix` for `channel.monitor_send` is available only if Setup counts at least one
  stage monitor and `monitorSends` is non-empty.

**Proof.**
- e43 gives `monitor-feedback / channel.monitor_send / down` on the XR18.
- A test for each family that has monitors: `channel.monitor_send` is available.
- A test that a setup with zero stage monitors never gets a monitor-send fix.

## Item 4. The check window is too short for slow measurements

**Cause.** PR 1 set one check window for every fix: 6 seconds after small moves, 8 after
big ones and faders. The after reading is the average over the 5 seconds ending at the
window's end (`READING_SECONDS = 5` in `packages/engine/src/decide.ts`). Several
measurements look much further back than that:
- `level.dose_fraction` accumulates over the service;
- `level.swing_db` and `level.peak_jump_db` use the last 20 seconds of speech;
- `lowend.kick_count` and `lowend.thump_count` use 30 seconds;
- `feedback.tail_s` needs a note to end;
- the balance metrics need 30 frames (`MIN_FRAMES = 30` in
  `packages/engine/src/balance.ts`).

Measured after 6 to 8 seconds, those barely move, so a correct fix reads "No change". The
worst case is the ear-safety fix: turning the main down is right, and Etí says it did
nothing.

**Exact change.**

1. **Find each measurement's real look-back time by measuring it, not by reading the
   code.**
   - Add `integrationSeconds` to every entry in `packages/knowledge/src/metrics.ts`.
   - Write a step-response harness in `packages/engine` (`metric-step.test.ts`). It feeds
     the real pipeline a synthetic signal that changes once, then records how long each
     metric takes to cover 90% of its final change (t90). Examples of the change: the
     level drops 4 dB; the 50 to 160 Hz zone drops 4 dB; speech swing changes; the keys
     template drops 4 dB in a taught mix.
   - Set `integrationSeconds = ceil(t90)` for each metric the harness can drive. The test
     asserts that the stored value is within one second of the measured one, so the table
     can never drift from the code again.
   - Metrics the harness cannot drive (for example `room.rt60_s`, which comes from the
     soundcheck) are marked `integrationSeconds: null`. No problem may use them in
     `verify`, and a validator test enforces that.
2. **Fast proxies where they exist.** In the problem YAML, verify a fix with a fast metric
   that the move changes right away. Keep the slow metric for detecting the problem.
   - `ear-exposure-high`: verify with `level.dbfs`, expecting a drop of 2 dB. Turning
     the main down 3 dB lowers the level at once, even though the dose takes minutes to
     show it. Use `level.dbfs` (the A-weighted slow level relative to full scale), not
     `level.spl_a`: `level.spl_a` is missing until the phone is calibrated, and a drop in
     dB needs no calibration.
   - `too-loud-for-moment`: verify with `level.dbfs`, expecting a drop of 1.5 dB, if
     `level.over_moment_db` turns out slower than the window.
   - Write down every other proxy you choose, and why, in the YAML `note`.
3. **The window for each check.**
   - `window = max(settle, integrationSeconds(verify.metric) + 1)`, capped at 30 seconds.
   - Settle stays at 6 seconds after small moves and 8 seconds after big ones, as
     `answers.md` decided.
   - The after reading covers only time after the move. Use
     `reading(metric, endsAt, max(doneAt + 1, endsAt - READING_SECONDS))`: start one
     second after "I did it", so the moment the hand was still moving is not counted.
   - Feedback still goes to the front at any time during a long check, as now.
4. **The words for a long check.** When the window is over 10 seconds, the progress line
   says "Listening for the change. This one takes about 20 seconds.", with the real
   number rounded to 5 seconds. Otherwise it says "Listening for the change."
5. **A validator rule.** For every problem, `verify.metric` has a non-null
   `integrationSeconds`, and the resulting window is at most 30 seconds. CI fails
   otherwise.

**Proof.**
- **Replay.** Turning the main down 3 dB during a loud stretch gives "That helped." for
  `ear-exposure-high`. Make it fail on the old code first.
- **Replay.** A compressor fix for `speech-level-swinging` waits about 20 seconds before
  its result.
- **Unit test.** No verify window is shorter than its metric's `integrationSeconds + 1`.

## Item 5. Advice that contradicts itself

**Cause A: the feedback screen.**
- The answer says "Feedback. Turn down the main voice now." and, below it, "How loud: Too
  quiet" and "The low end: Too heavy" are both in orange.
- The volunteer is told to turn something down and also sees "too quiet" flagged as
  urgent.
- `docs/design.md` says orange is only for what the volunteer must do now. A tile is
  never that.

**Cause B: the order of moves.** The engine offers "Bring up the main speakers a little."
while "The low end: Too heavy" is active. Raising the main raises the boom too, so the
heavy low end gets louder. That breaks the problem bank's own rule to fix the cause first.

**Cause C: after a ring.** "Safety first" stops boosts only while feedback is active. When
the ring stops, a "bring up" can come at once on the channel that just rang, or on the
main, which starts the ring again.

**Exact change.**

1. **Colour.** Tile words are never orange. A tile shows its state with the word, the
   word's weight (semibold when off target) and the marker on its bar. Orange appears
   only in:
   - the answer text, when it asks for an action;
   - the "I did it" button;
   - the Feedback watch line, while a ring is being tracked.

   Put this rule in `docs/design.md` and enforce it with a test on the Live component:
   with feedback active, no tile element has the accent class.
2. **During feedback or distortion,** the four tiles and the Ears line are dimmed to the
   dim text colour, with a one-line note above them: "Other readings wait until the
   ringing stops." (for distortion: "until the sound stops breaking up").
3. **New combination rules** in `packages/knowledge/combinations/combinations.yaml`:
   - `low-end-before-louder`: while any of `sub-too-heavy`, `boomy-room-mode` or
     `lowmid-buildup` is active, suppress `too-quiet-for-moment`. Note: "Bring the low end
     into line before raising everything; raising the main lifts the boom with it."
   - `no-raise-after-ring`: for 30 seconds after `feedback-active`, `feedback-building`
     or `monitor-feedback` clears, no `up` or `boost` fix may touch the main fader or the
     channel that rang. Implement this in the decider: it knows when feedback cleared and
     which channel the ring card named. Test it with a fake clock.
4. **Consistency between the answer and the tiles.** If the answer is a "bring up" fix,
   the How loud tile must read "Too quiet". If the answer is "reduce", it must not read
   "Too quiet". Add a test across the decision layer and the tile model in
   `apps/web/src/lib/answer.ts` that the two never disagree.

**Proof.**
- A replay with too quiet and boom together: the first card is the low-end fix, and "Bring
  up the main" comes only after the boom clears.
- A replay where a ring clears: no boost on that channel or the main for 30 seconds.
- The Live component test from step 1.

## Item 6. Balance: make it honest before it gives instructions

**Cause.**
- `packages/dsp/src/balance/nmf.ts` uses one fixed spectral shape per input (rank one) on
  one-third-octave bands, about 30 numbers.
- Voice, keys and guitar share most of 200 Hz to 4 kHz, so one shape each cannot tell
  them apart reliably.
- A keyboard changing patch (piano to pad to organ) no longer matches its shape at all.
- `nmf.test.ts` builds its test mixes from the same single shapes the estimator assumes,
  with a few dB of random wobble. So the 2 dB and 3 dB results only prove the code agrees
  with its own assumption, not that it hears a real band.

**Exact change.**

1. **Resolution.** Use one-sixth-octave bands from 50 Hz to 12 kHz (about 47 bands), for
   balance only. Use `fractionalOctaveBands(6, ...)` in `packages/dsp/src/bands.ts`.
   Leave the rest of the meters as they are.
   - Start at the lowest band that `minReliableHz` allows for the FFT size balance uses,
     if that is above 50 Hz. If the current FFT size cannot resolve 1/6 octave down to
     about 60 Hz, give balance its own larger FFT, and state the cost in the speed test.
2. **Several shapes per input.**
   - During "Teach Etí your band", learn K = 4 shapes per input by unsupervised NMF on
     that input's taught frames. Use KL divergence, 200 iterations, a fixed seed so runs
     are repeatable, and frames gated so silence is skipped.
   - Also learn K = 2 background shapes from 5 seconds of the room with nobody playing,
     taken at the start of the teach step.
   - At run time, an input's level is the sum of its shapes' weights.
   - Store the shapes with the setup. Old single-shape templates load as K = 1 and still
     work. This is a migration with a test.
3. **A confidence the volunteer can trust.** An input's estimate is "trusted" only when
   all of these hold:
   - its reconstruction share is good: the residual is under 25% of the energy in the
     bands where that input's shapes carry 80% of their energy;
   - the estimate has been stable for 8 seconds (standard deviation under 1.5 dB);
   - the recogniser says the instrument is present;
   - the input was taught in this setup.

   Otherwise its row says "Not sure".
4. **Balance fixes stay off by default.**
   - Keep the band tile on for everyone. It is information only.
   - Balance problems produce cards only when the setup setting `balanceAdvice` is true.
     It is false by default and switched on in Developer mode.
   - Daniel turns it on after the first recorded Sunday shows it agrees with his ears.
   - State this in the About screen's "What Etí can and cannot hear yet". Keep the
     wording plain.
5. **Honest synthetic tests.** Replace the mixes in `nmf.test.ts`. Build sources from
   time-varying, harmonic synthesis:
   - **Voice:** a glottal pulse train with a changing f0 between 100 and 250 Hz, through
     moving formant filters for five vowels, with gaps between syllables.
   - **Keys:** chords of decaying harmonic partials with an inharmonicity term, in three
     patches with different spectral envelopes (piano, pad, organ).
   - **Bass:** single notes from 41 to 200 Hz.
   - **Kick:** a decaying 50 to 60 Hz sine with a click.

   Mix them with known gains, convolve with a synthetic room (an exponential-decay
   response with RT60 of 1.2 s), and add pink noise 30 dB down.

   Teach on one excerpt; test on a different excerpt with different notes and vowels.
   Required:
   - main voice within 2 dB, and keys, bass and kick within 3 dB, on the median of 20
     seeded trials; the 90th percentile within 4 dB;
   - **the key test:** teach keys on the piano patch, play the pad patch live, and the
     keys estimate must come out untrusted (confidence under the threshold), not wrong
     and trusted. Wrong and confident counts as a failure.
6. **Ground truth from Daniel's desk.** The XR18 records 18 channels over USB. Add
   `tools/replay balance-eval`, which takes:
   - a folder of channel stems recorded from the XR18 during a service;
   - the phone's own recording of the same service;
   - a small JSON file naming each channel's role.

   It lines the two recordings up by cross-correlation on the first 60 seconds. Then, for
   every 10-second stretch, it compares the change in each input's estimated relative
   level with the change in that stem's measured loudness. Comparing changes cancels the
   room and PA, which the stems never pass through. It reports the correlation and the
   median absolute error of the changes, per input.

   Write `docs/recording-guide.md` steps for Daniel to record the stems and the phone
   together on a Sunday. Phone recording is the existing Developer-mode recorder. The
   stems stay on Daniel's laptop; nothing is uploaded.

**Proof.** The new `nmf.test.ts` passes, including the patch-change test. The
balance-eval tool runs on a synthetic folder in a test.

## Item 7. Clarity: the noise measure is biased toward "Hard to follow"

**Cause.** `packages/engine/src/clarity.ts` keeps one A-weighted level per second for 30
seconds. It takes the 10th percentile as "noise between phrases" and the 80th as speech.
Pauses between phrases are usually 0.2 to 0.6 seconds, so one-second samples almost never
land in a pause. The "noise" is mostly speech, the speech-to-noise ratio comes out a few
dB, and a clear room reads "Hard to follow".

**Exact change.**
1. Use the engine's 10-frames-a-second levels: 100 ms A-weighted Leq per frame. Keep 30
   seconds (300 frames) of them.
2. **The ambient floor** is the 5th percentile of the 100 ms levels over the last 10
   minutes, from frames that are not clipping or handling noise. If the soundcheck
   recorded a silence level, use the higher of the two.
3. **Speech-active frames** are frames at least 10 dB above the ambient floor while the
   moment is Speaking.
4. **The speech level** is the energy mean of the speech-active frames (convert to power,
   average, convert back), not a percentile.
5. **The noise level** is the 10th percentile of all frames in the 30 seconds (the gaps),
   but never below the ambient floor. When the band is playing under the speech, that
   noise includes the band, which is correct, because the band masks words.
6. Use the per-octave signal-to-noise ratio. Build it from one-third-octave levels of
   speech-active and gap frames, grouped into the seven STI octaves. `sti()` already
   accepts one value per octave.
7. Keep the IEC 60268-16 weights already in `packages/dsp/src/clarity/sti.ts`. They are
   correct.

**Proof.** A test with a speech-like signal: noise modulated at a 4 Hz syllable rate, with
0.3-second gaps, a known SNR of 15 dB, and RT60 of 1.0 s. The estimated STI is within
0.05 of `sti()` computed directly from those true values. Run the old estimator on the
same signal and confirm it fails.

## Item 8. Design polish

1. **One top bar on every screen:** the logo mark (`apps/web/public/icon.svg`, unchanged)
   on the left, the context on the right. Setup and Mixer currently show the words "Tesh
   Labs" instead. Remove that text bar everywhere.
2. **Home with a setup:**
   - The first thing on the screen is the setup name in the answer style, with a full-width
     "Start listening" button.
   - Then "Next Sunday" (at most five lines from the last report), then past services.
   - Setup management (change, add, rename, copy, delete) moves into a "Manage setups"
     sheet, opened from a single row. No underlined links in a row.
3. **Tiles.** Give the bar track `#2c2c28`, the "right" zone `#4a4a44`, and the marker
   `#ecebe6` at 2 px wide and the full bar height. The off-target word is semibold, never
   orange (item 5).
4. **Numbers:**
   - Without a calibration, the dB(A), dB(C) and LAeq figures show as approximate with a
     small "phone not calibrated" note. With one, show them plainly.
   - Short-term loudness on a phone mic is relative. Label it "relative" and give it in
     LU against the moment's middle, not in LUFS.
5. **Setup.** The main voice is always one input. Remove its minus button, and keep the
   line "The pastor and the lead singer use this one."
6. **Sentences.** Instrument names take "the": "Reduce the keyboard a little.", "Cut some
   low mids on the keyboard." Numbered inputs do not: "Turn down backing voice 2 a
   little." The default channel name for the catalogue item "Keyboard or piano" is
   "Keyboard". Update the golden tests.
7. **Design fixtures, so every state can be checked.** Add a separate Vite entry,
   `apps/web/fixtures.html`, built only by `npm run build:fixtures` and never deployed. It
   renders each screen from fixed data:
   - Live: good, fix, checking (short and long check), each result, feedback, distortion,
     waiting, hold still, numbers on;
   - Home: no setup, one setup, two setups;
   - Setup, Mixer (analog, digital, other), Soundcheck, Teach Etí your band, Learn, the
     Report, States (every failure message), About.

   Take every screenshot from it at 390 px into `docs/design/rework/`, replacing the old
   ones. Name each file after the state it really shows. The old "live-good" file showed
   a fix, not a good state.

**Proof.** The fixtures build passes in CI (add it to `ci.yml`), and every screenshot
listed above exists in the PR.

## Item 9. The evaluation set matches Daniel's decisions

**Cause.** `docs/eval/situations.json` still holds the old drafts for the four cases
`answers.md` decided. Some titles still say "Sermon" and "Notices".

**Exact change.**
- Set `expected` to Daniel's decisions in `docs/answers.md` item 10:
  - e19: `choir-unclear`, a channel EQ cut on the choir channel;
  - e31: `bass-guitar-too-loud`, the bass guitar fader down;
  - e43: `monitor-feedback`, `channel.monitor_send` down;
  - e56: `ear-exposure-high`, the main fader down.
- Add `"source": "answers.md item 10"` to each. These are decisions, not drafts.
- Rename "Sermon" and "Notices" in titles to "Speaking".
- `npm run eval` must show all four agreeing. If one does not, fix the engine or the bank,
  not the expectation.

## Item 10. Mixer figures from sources

PR 3's builder could not open the makers' manuals. The figures below come from makers'
manuals, spec sheets or retailer listings that restate them. Apply them, put the URL in
`specSource`, and remove the matching `todo`. Keep `verified: false`: that field means
checked on a real desk by a person.

- **Yamaha MG10XU** (the `yamaha-mg` profile) has two strips:
  - **Channels 1 to 4 (mono):** HIGH 10 kHz shelf, MID 2.5 kHz peaking, LOW 100 Hz shelf,
    each +/-15 dB. HPF 80 Hz at 12 dB per octave. 1-knob COMP.
  - **Stereo channels:** HIGH and LOW only.
  - Sources: https://de.yamaha.com/files/download/other_assets/1/331001/mg10xu_en_om_c0.pdf
    and https://jp.yamaha.com/files/download/other_assets/4/331504/MG10XU.pdf
- **Yamaha MG large** (MG12XU and up):
  - **Mono strips:** MID peaking, sweepable from 250 Hz to 5 kHz.
  - **Stereo strips:** MID fixed at 2.5 kHz peaking.
  - **All strips:** HIGH 10 kHz shelf, LOW 100 Hz shelf, +/-15 dB.
  - Source: https://europe.yamaha.com/en/business/audio/products/mixers/mg/specs.html
- **Mackie ProFX (small, v1)** (`mackie-profx`): LOW 80 Hz shelf, MID 2.5 kHz peaking,
  HI 12 kHz shelf, +/-15 dB.
  - Source: https://www.manualowl.com/m/Mackie/ProFX8/Manual/346136?page=19
- **Mackie ProFX v2, 16, 22 and 30** (`mackie-profx-large`):
  - **Mono strips:** MID sweepable from 100 Hz to 8 kHz, +/-15 dB.
  - **Stereo strips:** a fixed peaking MID.
  - Source: https://www.manualowl.com/m/Mackie/ProFX8v2/Manual/469903?page=12
- **Soundcraft Signature 10 and 12:**
  - **Most strips:** 60 Hz, MID swept from 140 Hz to 3 kHz, 12 kHz, +/-15 dB.
  - **Channels 11 and 12 on the Signature 12:** 60 Hz, 1 kHz and 12 kHz.
  - Source: https://mixdownmag.com.au/reviews/mixers/soundcraft-signature-12-mixer/
- **Soundcraft Signature 16 and 22:** 4 bands with two swept mids. The sweep ranges are not
  in the sources found.
  - Remove the guessed 500 Hz to 8 kHz and 100 Hz to 3 kHz ranges.
  - Set both mids to a sweep of 100 Hz to 8 kHz with a `todo`, and lower the profile's
    EQ fixability by marking `rangesUnsourced: true`. `bandReach` then caps fixability at
    0.6.
  - Source: https://soundtech.co.uk/professional-audio/soundcraft/signature-series
- **Soundcraft EPM:** mono strips 3-band with a swept mid; stereo strips 2-band. Ranges
  `todo`.
  - Source: https://www.andertons.co.uk/soundcraft-epm12/
- **Behringer Xenyx X1204USB:** 3-band EQ, +/-15 dB, 75 Hz low cut, one-knob compressor on
  the mono channels.
  - Source: https://www.behringer.com/en/products/0601-ACW
  - The band frequencies are not in that source. Keep them only if another source gives
    them, and cite it; otherwise mark them `todo` and `rangesUnsourced`.
  - **QX models:** 2.5 kHz MID. Source: https://www.behringer.com/en/products/0601-AFS
  - **UFX:** mono channels with a semi-parametric mid. Source:
    https://r2.gear4music.com/media/14/147900/download_147900_2.pdf
- **Behringer XR18, XR16, XR12:**
  - **Inputs:** low cut and a fully parametric 4-band EQ.
  - **Main LR and the 6 aux buses:** a 6-band parametric or 31-band graphic EQ.
  - **Analyser:** a 100-band RTA.
  - **Vocabulary:** the outputs are called "Bus 1" to "Bus 6" in X AIR.
  - Source: https://www.zzounds.com/pagearea--61/item--BEHX18
- **Behringer FLOW 8:**
  - **Every channel:** 4-band EQ and compressor.
  - **Main and monitor buses:** 9-band parametric EQ and limiter.
  - **Gain:** EZ-Gain sets it automatically, so for `voice-distorting` on FLOW 8 the first
    fix is "Run EZ-Gain on the main voice" before any gain turn.
  - App: FLOW Mix.
  - Source: https://www.behringer.com/en/products/0603-aew
- **Allen & Heath SQ and CQ:**
  - **Inputs:** HPF, gate, 4-band PEQ (the LF and HF bands can be shelf, bell or filter),
    compressor.
  - Sources: https://support.allen-heath.com/hc/en-gb/articles/4402943261201-SQ-Working-with-Processing
    and https://support.allen-heath.com/hc/en-gb/articles/48456982859793-CQ-PROCESSING-screens
- **Allen & Heath Qu:**
  - **Inputs:** HPF, gate, 4-band PEQ, compressor.
  - **Mixes:** PEQ, 1/3-octave graphic EQ, compressor.
  - **Qu-5, Qu-6 and Qu-7:** a Feedback Assistant on mixes. For `monitor-feedback` and
    `feedback-active` on those models, add a Learn note naming it.
  - Sources: https://www.allen-heath.com/content/uploads/2023/06/Qu_Brochure_AP9457_5_Web.pdf
    and https://www.allen-heath.com/content/uploads/2026/10/Qu-7_Qu-7D_TechnicalDatasheet_Iss3.pdf
- **Yamaha TF:**
  - **EQ:** 4-band PEQ on CH 1-32, AUX and STEREO; HPF on input channels; graphic EQ after
    the PEQ on output buses.
  - **1-knob EQ:** Vocal or Intensity.
  - **Gain:** GainFinder shows green between -22 and -16 dBFS, so for `voice-distorting`
    on TF the where line can say "until GainFinder is green".
  - Sources: https://www.manualslib.com/manual/940513/Yamaha-Tf5.html?page=21 and
    https://usa.yamaha.com/products/proaudio/mixers/tf/faq.html
- **Yamaha DM3:** 4-band PEQ on CH 1-16, ST IN, FX RTN, MIX, STEREO and MATRIX; HPF on
  CH 1-16; 1-knob EQ mode.
  - Source: https://manual.yamaha.com/pa/mixers/dm3/rm/en-US/6346138123.html

Everything else keeps its `todo`s. List every `todo` that remains in the PR description,
grouped by profile, so Daniel or a volunteer can check them against a real desk.

## 11. Daniel's answers to the "Rework questions"

- **R3-1:** as item 10. Daniel checks the XR18 on his own desk.
- **R4-1:** agreed. The 1-knob EQ is only for voice channels.
- **R4-2:**
  - Instruments take "the", using the channel name the volunteer typed, in lower case
    except proper names.
  - The default name for "Keyboard or piano" is "Keyboard".
  - Main voice is "the main voice", backing voices are "backing voice 1", "backing voice
    2", and so on.
- **R6-1:** keep the defaults, marked provisional.
- **R6-2:**
  - The band plays each instrument alone from the stage while the phone listens from the
    seats, like a normal line check.
  - Soloing at the desk does not work: the phone must hear each instrument through the
    speakers in this room.
  - The Teach screen says this in one line.
- **R7-1:** agreed. The words tile shows only in Speaking.

## 12. Before you report

Go through this list and answer each line in the final report with yes or no, and the
evidence:

1. GitHub's check runs on every PR from #32 upwards, word for word, all finished. None
   failing.
2. `npm run ci:local` passes on `rework/10-design-polish`.
3. `git grep -n -i "sermon\|announcements"` shows only the allowed places in item 1.
4. On the MG profile, `pickEqBand(500)` returns null, and no golden row names a band more
   than one octave from its problem frequency.
5. e19, e31, e43 and e56 agree in `npm run eval`, with zero unsafe recommendations.
6. Every `verify.metric` has a measured `integrationSeconds`, and the ear-safety replay
   says "That helped."
7. The Live feedback fixture shows no orange outside the answer, the "I did it" button and
   the Feedback watch line.
8. The balance patch-change test passes, and `balanceAdvice` is false by default.
9. The clarity test with 0.3-second gaps is within 0.05.
10. Every screenshot from item 8 is in `docs/design/rework/`, named after its real state.
11. The list of remaining mixer `todo`s is in the PR description.

The report ends with the preview link of each new PR, taken from the Cloudflare bot
comment on that PR.
