# Later

Ideas that belong to a later phase or version. Nothing here is built until the plan
says so.

- Two-phone mode: a listener phone in the seats, a viewer phone at the desk.
- Controlling digital mixers over the network (advice only in version 1).
- Yoruba and Pidgin interface.
- Accounts, multi-church dashboards, payments.
- Optional low-cost external measurement mic.
- Per-instrument level on the Live screen (Too quiet or Too loud for keys, guitar and so on). Phase 3 only says whether an instrument is playing, because the level of one instrument inside a mix cannot be measured from one phone in the seats. Needs either a trained level head or the optional mixer connection.
- The "Can people hear the words?" tile.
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

## Soundcheck ideas not built in Phase 2

- Left and right speaker check, and subwoofer against tops. The sweep plays through everything at once from one phone, so the app cannot say "both main speakers working" yet. Needs a second set of passes with one side muted, guided step by step.
- Name the position of a ringing risk against a channel ("pastor mic area") once the channel map and the mic positions are known.
- Measure delay between the main speakers and the sub (the arrival times from the sweep already hold it).
