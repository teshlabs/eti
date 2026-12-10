# Later

Ideas that belong to a later phase or version. Nothing here is built until the plan
says so.

- Two-phone mode: a listener phone in the seats, a viewer phone at the desk.
- Controlling digital mixers over the network (advice only in version 1).
- Yoruba and Pidgin interface.
- Accounts, multi-church dashboards, payments.
- Optional low-cost external measurement mic.
- Live screen rows that wait for Phase 3: the voices group (needs channel and mic knowledge from Setup), band rows (kick, bass, drums per instrument) and the "Can people hear the words?" tile.
- Moment-aware loudness targets (sermon, worship, announcements). Phase 1 only has safety words.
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

## Soundcheck ideas not built in Phase 2

- Left and right speaker check, and subwoofer against tops. The sweep plays through everything at once from one phone, so the app cannot say "both main speakers working" yet. Needs a second set of passes with one side muted, guided step by step.
- Name the position of a ringing risk against a channel ("pastor mic area") once the channel map and the mic positions are known.
- Measure delay between the main speakers and the sub (the arrival times from the sweep already hold it).
