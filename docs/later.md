# Later

Ideas that belong to a later phase or version. Nothing here is built until the plan
says so.

- Two-phone mode: a listener phone in the seats, a viewer phone at the desk.
- Controlling digital mixers over the network (advice only in version 1).
- Yoruba and Pidgin interface.
- Accounts, multi-church dashboards, payments. Accounts would also sync saved setups across phones: a setup is already one self-contained record with a stable id, createdAt and updatedAt, with its services pointing back by setupId.
- Studio mode: near-field monitors, no audience position, and wording for a room with no audience.
- Optional low-cost external measurement mic.
- Per-instrument level on the Live screen (Too quiet or Too loud for keys, guitar and so on). Phase 3 only says whether an instrument is playing, because the level of one instrument inside a mix cannot be measured from one phone in the seats. Needs either a trained level head or the optional mixer connection.
- Replace the interim moment and instrument rules (packages/ml/src/interim.ts) with trained heads once consented church recordings exist (training/ has the pipeline).
- Talking drum detection: YAMNet has no class for it, so it needs a trained head. The app says "not yet detectable" until then.
- Tone target curve and zone tolerance are provisional defaults; tune them against recorded services with Daniel.

## Calibration redesign: one phone with an external speaker

The current calibration plays pink noise from a second device. The common case is one
phone and a church PA, so redesign it around that:

- Offer a downloadable pink noise file (a WAV the volunteer plays through the mixer from
  a laptop, a second phone or a USB stick) so the speakers carry the noise.
- Add a steady-level check before the reference reading is accepted: listen for about 10
  seconds and reject the run if the level moves by more than 2 dB, telling the volunteer
  to hold still and keep the noise steady.
- Explain the grey Play button on the Samsung S21 FE: it stays grey while another app owns
  the audio output, so the volunteer needs to stop that app before the file will play.
  Write the plain-words fix once it is reproduced on the phone.

## Hearing the balance: after PR 6

- A learned balance head. A small network that reads the same spectrum and predicts each input's level directly, trained on multitrack stem datasets mixed at random gains. Check each dataset's licence for training and for shipping the weights before using it; MUSDB18 and similar sets are restricted to research use in places, and church music is not well covered by any of them. Needs recordings from Daniel's church with the stems.
- Benchmark EfficientAT MobileNet against YAMNet on the S21 FE for recognition accuracy and time per frame, since a better recogniser also helps the balance gate. Round 3 measured it on the build machine and on Etí Church Bench (docs/decisions/0003-efficientat-ear.md); the phone figures (time per patch, memory) are still to take, with Chrome remote debugging, and the start-up timing decides per phone until then.
- Round 3 follow-ups for instrument recognition (numbers in docs/church-bench-results.md):
  - Move the moments onto mn10's own AudioSet scores so YAMNet can be dropped; that removes one model's time and about 118 MB.
  - Real church recordings, consented, labelled per hop: the bench is rendered and its talking drum, choir, backing vocals and congregation are built from substitute recordings.
  - Material for electronic kit, flugelhorn and a plain hand drum (none in open-licence sources found this round); more gong and crowd (under 2 hours each).
  - The talking-drum glide check is wired but off: in full mixes the pitch tracker locks onto other instruments. A source-separated low band, or a head trained on real talking drum, would be the next try.
  - Venue line-check templates settle not-sure families; measure that on recorded line checks once Daniel records some.
  - A phone memory test for the 150 MB budget: nothing holds it today, and YAMNet alone adds about 118 MB on the build machine.
- Learning the templates from the service itself, with no teaching step, by finding moments when one input plays alone.
- Teaching on the Home screen as a one-tap "Teach again" for when the band changes.
- Field check: teach a real band, then raise one fader by 6 dB; the estimate for that part should move by about 6 dB within 2 dB.
- Field check: the balance estimate with a full congregation singing.

## Clarity: after PR 7

- Field check: in a real hall, compare the words tile with how a listener at the back follows a talker. The index is the simplified method (no auditory masking, no level-dependent terms), so treat it as good to about 0.05 against the full one in ordinary rooms and unverified in the field.
- Band-by-band speech-to-noise ratio. The tile uses one ratio for every octave because the phone's level meter is broadband; the octave levels exist in the spectrum and could replace it.
- Measure the 8 kHz octave decay in the sweep (it now repeats 4 kHz).

## Field checks pending

Nothing here has been checked on a real phone or in a real church. Do not mark a line as
passed until Daniel has done it and written the result next to it.

### Phase 1: Hear
- Two full recorded services run through replay with no false feedback alarm.
- Level meters read within 2 dB of a reference SPL app after calibration.
- Induced ring caught within 1 second on the S21 FE.
- Audio thread under 30% of its budget on the S21 FE (Developer mode speed test).

### Phase 2: Room
- A first-time volunteer finishes Setup, Mixer and Soundcheck in under 5 minutes (time one on the S21 FE).
- Three sweep passes agree within 1 dB per band in Daniel's church. If they do not, note which bands fail; the 1 dB rule is as the plan states, and real rooms with people moving may need a looser limit for the lowest bands.
- The played processing test on the S21 FE: it should call the phone clean when Android reports raw audio, and the 25 dB band-limit and 20 dB covered-mic limits are provisional until compared with real phones.
- Time the room analysis (three deconvolutions) on the S21 FE. On the build machine it takes about 3 seconds for three passes at 48 kHz.
- Check each mixer profile against the real desk: knob names, fixed frequencies, ranges. All except the two generic profiles are marked `verified: false`.

### Phase 3: Recognise
- Moment accuracy of at least 90 percent, confirmed within 3 seconds, on at least three recorded services from churches not used in training. Until trained heads exist this is the interim rules; write the confusion matrix next to the result.
- Instrument presence of at least 85 percent on the same recordings.
- Model time under 40 ms a patch on the S21 FE (the build machine median is far lower; a phone is the real test). The count of dropped patches is posted with each result; it should stay at zero.
- First guess inside 1 second and confirmed inside 3 seconds on the phone, from the moment Start listening is tapped, including the first-ever load of the 15 MB model on a Nigerian mobile connection.
- YAMNet on real church audio: its class scores for choir, piano, organ and drum kit were only tested on synthetic signals and the reference clip. Check them on real recordings before trusting the rules.
- A single drum fill or a short spoken line does not flip the moment in a real service.
- The labelling page works on the S21 FE: play a 30-second clip, label it, save the table.
- The moment-aware loudness ranges in docs/questions.md match what Daniel's ears call right for each moment.

### Phase 4: Advise
- Daniel answers the 57 situations in docs/eval/situations.json. Target: at least 80% agreement with his answers and zero unsafe recommendations. Until then the score only compares the engine with my drafts (93% on the last run, four disagreements listed in docs/questions.md).
- All 50 problems in packages/knowledge/problems are `draft-needs-daniel-review`. Read each one: thresholds, severity, the order of causes and fixes, the amounts, and the words.
- Run the advice on the phone at a real service: a heavy-bass or muddy-sound fix is offered after about 10 seconds, the "I did it" check comes back Helped, No change or Worse within about 15 seconds, and a Worse offers the move back.
- Check that the fader, knob and EQ phrases ("a finger-width", "about 2 o'clock") read right on each analog desk and the digital ones, against the real mixer.
- Check the feedback-first rule in a real ring: the first card must be about the ringing mic, and nothing in the list says to turn anything up.
- Deploy workers/brain: create the USAGE namespace, put its id in workers/brain/wrangler.jsonc, set the ANTHROPIC_API_KEY secret in the dashboard, fill ALLOWED_ORIGINS, then run `npm run eval -w @eti/replay -- --brain-url <address>`. The Worker has only been tested with a stand-in for the model.
- Confirm the model names in workers/brain/wrangler.jsonc (claude-haiku-5-5 live, claude-sonnet-5-5 reports) are the ones to pay for.

## Later: Advise follow-ups
- The app does not call workers/brain yet. The Worker and its checks are built and tested; calling it every few minutes and on events (new moment, failed fix, recurring problem, end of service) and showing its note under a card belongs with the report in Phase 5.
- The recogniser's speech rhythm is not passed into the situation, so the speech-clarity rule that needs it never fires. Pass `speechModulation` through the engine when the trained heads land.
- Ten problems cannot be measured by one phone (listed in docs/questions.md). They are written down and never fire. Several need a per-instrument level; that waits for source separation or a multitrack feed.
- Learn screen pictures are generic (faders, a knob). A picture of the exact screen of each mixer app would help but needs screenshots of each one.
- A "Not now" button on a card would let a volunteer skip a fix. The decision layer supports it (it quiets that problem for five minutes); the approved Live design has no button for it, so it is not on the screen.

### Phase 5: Remember
- A full real service (about two hours) on the S21 FE with no crash, then the report read against what Daniel remembers: the loudest point, the moments, the fixes, the rings.
- The report against a recorded real service run through replay, not only the synthetic one in tools/replay/src/service.ts.
- Engine restart under 2 seconds on the phone: from the last frame to listening again, measured with the watchdog's own outage figure. The logic is tested with a fake clock; reopening the microphone is the unknown part.
- Kill the app mid-service (swipe it away), reopen it: Home offers "Pick up where you left off?", and Carry on keeps the minutes already counted.
- Each state from docs/design/States.dc.html shown for real on the phone: revoke the microphone, cover it, hold it in the hand, play very loud music near it, let a call come in, go into airplane mode, drain or heat the phone. The pure rules and the browser watchers are tested; what each Android build reports (battery, processor pressure, permission change) is not.
- Battery and heat: the "Saving battery" state only dims the screen. Check it dims enough to matter, and that the listening still runs.
- Share on the S21 FE: the share sheet opens with the PDF attached and the text; Save as PDF gives a file that opens and reads well on the phone.
- The wording of the next-Sunday list (docs/questions.md item 17) against what a head of media would want.

## Later: Remember follow-ups
- Lowering the recogniser's rate when the battery is low or the phone is hot. Only the screen is dimmed so far.
- The report does not yet include the reasoner's notes; the app does not call workers/brain yet.
- Comparing this Sunday with the last (the level in the same moment, the same rings). The services are all kept, so it is a reading job, not a storage one.
- Deleting a past service from Home. The store supports it; there is no button.
- A report line for each instrument needs per-instrument levels, which one phone cannot measure.

### Phase 6: Android
None of these has been run on a phone. The APK builds in CI; nothing below has been installed.
- Install the debug APK from the workflow run on the S21 FE. The app opens, asks for the microphone and for notifications, and Start listening shows the live meters.
- UNPROCESSED on the S21 FE: Setup test signal reports processing off with the app, and the Live screen does not warn about phone processing. If the phone refuses it, the app falls back to VOICE_RECOGNITION and the screen should say it cannot confirm the sound is raw. Check which one was used (the numbers log records "app-raw", "app-processed" or "app-unknown").
- The "Etí is listening" notification is shown while listening and is gone after Stop. On Android 13 and later it needs the notifications permission; with it refused, listening must still work.
- Three hours of listening through app switches and screen lock: open WhatsApp, lock the screen for ten minutes, take a call, come back. The meters must carry on with no gap larger than a few seconds, and the report must cover the whole time. The unknown here is JavaScript in the web view being slowed or paused while the app is behind another one: the audio arrives as events from the service, so if the web view is paused the chunks wait or are lost. If this fails, the engine has to move into the service (Kotlin or native library) and that is a larger piece of work.
- Battery: under about 8% an hour with the screen off and the display dimmed during a listen. The service holds a partial wake lock so the processor keeps up; if the battery cost is too high, drop it and see whether the meters still hold.
- The recogniser on the native path: moments and instruments appear as in the browser. The chunks are copied to the recogniser worker; check the numbers agree.
- Soundcheck and Calibrate in the app use the web view's own microphone (they play a tone and need an audio graph). Check that the web view is allowed the microphone once the app has the permission, and that the tone is heard.
- Foreground-service start rules on Android 14 and 15: starting from the Start button while the app is on screen works; check it still works after the app was swiped away and reopened.
- Another app taking the microphone (a call, a recorder): the service stops with a message, the watchdog restarts capture, and the Live screen shows the right state.
- The numbers-only usage log: turn it on in About, finish a service, share the numbers, check the file holds only numbers.
- A signed release APK from a tag, installed over the previous release without uninstalling. Needs the four secrets in docs/android-signing.md.

## Later: Android follow-ups
- Run the engine inside the service instead of in the web view, if the check above shows the web view is throttled in the background.
- Recordings (the developer recorder) work only with the browser microphone, not the native capture. Add a native recorder if recordings are needed from the app.
- Soundcheck and Calibrate could use native playback and capture, so one microphone path serves the whole app.
- Sending the usage numbers somewhere. Today they stay on the phone until shared by hand; a Worker endpoint would need its own privacy review (docs/questions.md item 29).
- A Play Store listing, an app icon and splash screen of our own, and an in-app update prompt. The icon is still the Capacitor default.
- An iOS app. Not planned for the pilot.

## Later: after the code review
- A setting for "my EQ knobs are at the middle" (MixContext.knobsAtCentre exists and is tested, but no screen sets it, so advice always says a turn from where the knob is now).
- The app does not send an app-check token yet, because it does not call workers/brain. When it does, it must run a Turnstile challenge before each call and send the token in `x-eti-app-check`.
- Play Integrity for the Android app, if Daniel wants it (docs/questions.md item 32).
- Field check: run a real fix, tap "I did it" a while after making the change, and see that the before and after in the report are sensible.
- Field check: a ring that starts while a fix is being checked puts the ring first on the phone.
- Field check: in a loud room that makes the phone clip, feedback and too-loud tips still appear.

## Soundcheck ideas not built in Phase 2

- Left and right speaker check, and subwoofer against tops. The sweep plays through everything at once from one phone, so the app cannot say "both main speakers working" yet. Needs a second set of passes with one side muted, guided step by step.
- Name the position of a ringing risk against a channel ("pastor mic area") once the channel map and the mic positions are known.
- Measure delay between the main speakers and the sub (the arrival times from the sweep already hold it).

- Clarity floor from the soundcheck: the words measure takes `silenceDbfs` as the higher bound on its ambient floor, but the room check does not yet save the level of its silent stretch, so the floor is the 10 minute 5th percentile alone until it does.

## Later: after the silent-room test (the program gate)
- The gate judges music against how quiet the room gets (the 5th percentile of the last ten minutes). A service that starts already loud, or an engine restart in the middle of loud music, leaves no quiet in the window, so the floor sits near the music and the gate stays shut: Etí says "Nothing playing" and gives no advice (the safe failure, and the raw view stays on). Real speech and music are far more dynamic than the replay's steady noise, so this may not happen, but the first Sunday should tell. If it does: keep the floor across an engine restart, and cap it at the soundcheck's silence level plus a margin.
- The 12 dB, 2 second and 5 second figures, the 10 second wait before a floor is claimed and the 3 second hold for "Hold the phone still" after a thump with no voice are provisional (field).
- Without a recogniser (model not loaded, or off) the third condition cannot be judged, so the moment and level conditions stand alone and no input is held back from advice. Say so on the About screen once the recogniser can be switched off.

## Later: balance estimator (after item 6)

- Done in round 4: the frame-by-frame balance (packages/dsp balance/stream.ts, engine method "frames",
  shapes stored as optional fields on the same version-1 templates, so no migration was needed) and
  tools/replay balance-eval on real solo recordings mixed at known gains. Still to do: a volunteer's fader
  move refines only the old single template, not the shapes; teach the shapes from the move as well.
- balance-eval with a real phone recording of a real band alongside its stems (alignment, then the same
  scores), once Daniel can record a service with the desk's multitrack.
- createInputTrust (8 s steadiness) is not scored by balance-eval: the clips are too short.
- Reach 60% voice and 40% keys trusted coverage: the residual of harmonic sources is the limiter. Needs real
  recordings from Daniel, not more synthetic tuning.

## Later: design polish leftovers (item 8)

- Fixtures for Live good/fix/checking, each result, distortion, Soundcheck, Teach, Learn, Report and States: they need the program gate open or heavy storage and capture stubs.
- Single top bar with logo mark on every screen, Home "Next Sunday" block and "Manage setups" sheet, tile colours (bar track, right zone, marker) as specified: not done in this PR.

## Done: the program gate lockout

A service that starts in loud worship no longer leaves the gate shut: with no known floor the gate opens on a confident recogniser (score 0.6 or more, 2 s), and the soundcheck silence level seeds the floor. Still open: a phone with no recogniser and no soundcheck silence stays closed in a room that never got quiet, because nothing can then say that music is playing. The 6 dB quiet gap and 0.6 score are provisional.

## From design v2, foundations

- Android navigation bar colour: the Capacitor status bar plugin only colours the status bar. Following the theme on the navigation bar needs a small native plugin in apps/android; it is not built yet (needs Daniel's decision, see PR 1).

## From the master-prompt round

- Redraw every existing screen under design v3 and build the shared component library (docs/design-v3.md, "Decided, not yet built").
- Contact sheets of every screen and state in four themes at 360 and 412 px, checked by design-check.
- Motion tests (animations finish, interruptions settle, reduced motion swaps to fades) for the new screens.
- A full Live session end-to-end test through a fix and its check.
- Server verification of Google ID tokens, password reset by email, and sync, with the database (docs/accounts-and-venues.md).
- Etí Church Bench and everything that depends on it (docs/instrument-recognition.md, "Not done").

## From the design v3 round
- Contact sheets are made in Chromium on Linux only. Compare them with a real phone in both themes at
  360 and 412 px wide, and with the system font scale at 130 percent.
- A dark and a light launch splash (native, see native-batch.md).
- The Live screen reads the fused instrument frame in the Hearing strip only. The advice engine still
  reads the older 13 groups; moving it to the contract belongs with the next recognition phase and
  needs the replay evaluation to be rebuilt on the contract.
- More bench material for the 14 entries with no test material, and a real church recording
  (docs/recording-guide-instruments.md). Until then Etí names only the six entries that measured at 70
  percent precision or better.
- Physics cues (talking drum, shekere) are not wired into the live reading; wire entry by entry once
  the bench has material for them.
- Tablet layout is a centred 480 px column; a two-pane layout for tablets and desktops is not built.
- Use the speech clarity measured at soundcheck (STIPA, Dec 19) in the live "Can people hear the words?" tile, as a check on the figure predicted from the room's echo and noise. Today it is shown on the room check only.
