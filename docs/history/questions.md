# Questions for Daniel

Decisions only you can make. Each one has the safe default used so far, so nothing is blocked.

## Phase 2: Room

1. **Mixer profiles.** I wrote the profiles for the Xenyx, Yamaha MG, Mackie ProFX, Soundcraft EFX and Allen & Heath ZED from the usual layout of each family (three-band EQ, fixed or sweepable mid) without a desk in front of me. Which of your desks' EQ knobs and pitches are different? Until you check, every profile except the two generic ones is marked `verified: false` and the Mixer screen says "Based on the maker's manual, not yet checked on the mixer." Files are in `packages/mixers/profiles/`.
2. **Sweep loudness.** The soundcheck tone plays at half of full scale from the phone. How loud is that at the desk on your system? Default: unchanged, with the screen warning to tell people in the hall first.
3. **Echo wording.** I call a hall "High" echo above 1.2 seconds and "Low" under 0.7 seconds. Does that match how your church sounds to you?

## Phase 3: Recognise

4. **How loud is right for each moment?** These ranges, in dB(A), decide when the Live screen says "Too quiet" or "Too loud for worship". They are my starting point from common practice, not from your room. Sermon 70 to 82, prayer 60 to 78, notices 70 to 82, worship 78 to 90, praise 82 to 94, choir 74 to 88, keys solo 70 to 84, offering 68 to 84. Above 95 is always too loud. Which ones are wrong for your church? Defaults stay until you say. They live in `packages/engine/src/targets.ts`.
5. **Notices or sermon.** Both are speech, so Etí tells them apart by length: speech that has run less than 4 minutes since the last music is "Notices", longer is "Sermon". That means the first 4 minutes of a sermon after praise read as Notices, and then switch. Both have the same loudness range, so nothing else changes. Is 4 minutes right, or do you want a different rule (for example, always ask the volunteer)?
6. **Prayer.** Prayer is picked up as speech with soft keys under it, whispering, or many voices murmuring together. That is a guess. If prayer in your church sounds different (for example prayer in tongues, or loud corporate prayer over music), tell me what it sounds like.
7. **Rows say "Not sure".** Etí cannot yet tell how loud the keyboard or the guitar is on its own, so those rows say "Not playing" or "Not sure" and never "Too quiet". Only the subwoofers and the kick drum get a real Too quiet or Too loud. Is that acceptable for the pilot, or would you rather hide the rows that cannot judge?
8. **Labelling.** Who will label the recordings and from how many churches? The training pipeline needs at least three churches to split fairly. Every clip needs a consent reference before it can be exported.

## Phase 4: Advise

9. **Review the 50 problems.** Every entry in `packages/knowledge/problems/` says `status: draft-needs-daniel-review`. I wrote the thresholds, severities, causes, fixes and plain words from `docs/problem-bank.md` and common practice, not from your ears. The ones to look at first are the ones most likely to fire in a normal service: sub too heavy, low-middle build-up, boxy mids, harsh upper mids, lead vocal buried, too loud and too quiet for the moment, and feedback. Defaults stay until you say.
10. **Answer the evaluation situations.** `docs/eval/situations.json` has 57. My drafts are in `expected`; put yours in `daniel` (see `docs/eval/README.md`). Four are places where the engine and my draft disagree and I do not know who is right:
    - e19, choir unclear with warmth high: the engine says a general low-middle cut on the main EQ; my draft says cut the choir mics. Which first?
    - e31, bass guitar rumbling: the engine says turn the sub down; my draft says turn the bass guitar fader down.
    - e43, a low howl starting from the stage monitors: the engine says move the mic away or turn the monitor away; my draft says turn the monitor send down.
    - e56, notices with ears high and a harsh voice: the engine says turn the main down for the ears; my draft says cut the harsh band on the speaker's mic.
11. **Problems one phone cannot measure.** These are written down but never fire, because Etí cannot tell them apart from one phone in the seats yet: backing vocals overpowering the lead, one instrument dominating, talking drum too loud or too soft, guitar or violin lost, over-compression pumping, open mics adding noise, crowd noise covering speech, one main speaker not working, speakers out of balance, low-end rumble. Do you want any of them dropped from the bank, or left as notes for later?
12. **Severity versus feedback.** Feedback always comes first, then the highest severity. Where two problems tie, the one earlier in the alphabet wins so the answer never flips. Is there a problem you would always put above the others even without feedback (for example distortion)?
13. **How long a problem must last.** A problem has to hold for between 2 and 15 seconds before it is raised (set per problem, most are 8 or 10). That keeps one loud note from starting a fix, but it also means advice arrives late. Is 10 seconds about right for a heavy bass, and 3 seconds for a distorting system?
14. **Fader and knob words.** On analog desks Etí says "about a finger-width" for a fader and "turning it left about an hour" for an EQ knob, from the profile's knob span. It no longer says "to 2 o'clock", because that assumed the knob started at 12 and a touched knob does not. These are my words; tell me the ones your volunteers would actually use, and whether the knobs on your desks are normally left at the middle (then Etí can say clock positions again).
15. **Twenty-second pause.** After a big move (3 dB or more, or any fader) Etí waits 20 seconds before the next suggestion, and says "Give it a moment". Too long for a live service, or about right?
16. **The reasoner.** The Worker needs a Claude API key that you create and set as a Cloudflare secret (`ANTHROPIC_API_KEY`), a KV namespace for its spending counters, and the address the app is served from. Caps default to 120 calls a device a day, 2000 a device a month, 50000 in all per month. What monthly spend are you comfortable with? Until it is deployed the app gives the same advice from its own rules.

## Phase 5: Remember

17. **Next Sunday's list.** It is made by rules from the numbers: a ring that came back (with its pitch), a problem held for a minute or more or for 15% of the service, a moment that ran loud for two minutes, and a fix that did not help. At most five lines, and "Nothing to change" when the service was good. Is this the list you would write? What is missing?
18. **What counts as a good service.** The headline says "A good service" when the sound was in the right range at least 75% of the time and a mic rang no more than twice; "A loud service" when more than a quarter of the time was too loud; "A quiet service" for too quiet; otherwise "A mixed service". Are those the right cut-offs?
19. **Short services.** A listen under one minute gets no report and is not kept, so a mistaken tap does not fill the list. Is one minute right?
20. **Left running.** If the app is closed mid-service Etí offers to carry on for 6 hours; after that it finishes the service into a report by itself. Is 6 hours right?
21. **Prayer.** "Waiting for the music" shows for silence or crowd noise only, not for prayer: prayer has its own loudness range and hiss advice, so Etí keeps working through it. The approved design lists prayer under that state. Should it?
22. **A microphone that gives no sound.** I added one state that is not in the approved set: "Can't hear anything", when the mic gives silence for ten seconds. It is not the same as a quiet room. Is the wording right?
23. **Church name.** Setup now asks for "Name of this place" (default "My church"), because Home and the report show it. Do you want one name per church or one per hall?
24. **Share.** "Send to head of media" opens the phone's share sheet with the PDF and a text summary. There is no address book in the app, so you pick the person there. Is that enough?

## Phase 6: Android

25. **Foreground-service notification.** It says "Etí is listening" with "Tap to open the app", and there is no Stop button on it. Do you want Stop on the notification? It is easy to add, but a volunteer could stop it by accident from the lock screen.
26. **Battery and the wake lock.** The service keeps the processor awake while listening so the meters do not stall with the screen off. That costs battery. The target is under about 8% an hour; if your S21 FE does worse, which would you give up: the wake lock, or the 10 meter updates a second?
27. **Release signing.** Please make the key once, using docs/android-signing.md, and keep the backup somewhere other than the Codespace. Until the four secrets are set, tags cannot produce a release APK, only the debug build from the phase-6 branch.
28. **Version names.** Debug builds are `0.0.0-debug.N` (N is the workflow run number) and releases take the tag name, for example `v0.1.0`. Is that how you want to number them?
29. **Where the usage numbers go.** The optional numbers log stays on the phone and is shared by hand from About. I did not build an upload, because that needs a place to receive it and your decision on who can see it. Do you want an upload to a Worker, and if so who reads it? The default stays: nothing leaves the phone unless the volunteer shares it.
30. **App name and icon.** The app is called "Etí" with the standard Capacitor icon. Do you have an icon, or should I make a plain one from the logo in docs/design?
31. **Notifications permission.** On Android 13 and later the app asks for permission to show notifications together with the microphone. Some volunteers will refuse the second; listening still works but the "listening" notice is hidden. Is that acceptable, or should Etí insist?

## After the code review

32. **Who may call the reasoner.** The Worker now needs a per-address rate limit (20 calls a minute) and a Cloudflare Turnstile token, on top of the per-device and monthly caps. Turnstile shows the call came from a real browser or web view on a site registered for Etí; it cannot show the caller is the Etí APK itself. Proving that needs Google Play Integrity, which needs the app on Google Play (even as an internal test). Do you want that, or is Turnstile plus the caps enough for the pilot? The app does not call the Worker yet, so nothing is switched on.
33. **Turnstile widget.** Please create a Turnstile widget in the Cloudflare dashboard with the app's address and `localhost` (for the Android app) as allowed hostnames, and set its secret as the `TURNSTILE_SECRET` Worker secret.
34. **Fix retry time.** A fix that did not help is offered again after the moment changes, or after 15 minutes. Is 15 minutes right?
35. **Couldn't tell.** When the music changes or the overall level moves more than 4 dB while Etí is checking a fix, the card says "Couldn't tell. The music changed while Etí was listening." and the fix may be offered again. Is 4 dB the right line, and is the wording right?
36. **Loud rooms and clipping.** While the phone is clipping, Etí still gives feedback, too-loud, distortion and ear-safety advice, and holds back balance and tone advice. Is that the right set?


## Rework questions

Questions raised while building the rework. Each has the safest default noted; the build did not wait for answers.

- R3-1. Mixer profile figures (EQ corner frequencies, sweep ranges, band counts, low cut corners). The maker manuals could not be read from the build machine, so figures not in the starting facts are a sweep with a todo, and every profile is marked not verified. Default: advice names the knob and a direction, and says what the knob can reach. Needed: Daniel or a volunteer reads each printed spec and fixes the todo lines in packages/mixers/profiles.
- R4-1. The TF and DM3 one-knob EQ is only offered for a voice channel (option Vocal); other channels use the four bands. Default: bands for everything but voices, because the one-knob EQ cannot make a 300 Hz cut on a keyboard. Needed: Daniel says whether he would use 1-knob EQ for other instruments.
- R4-2. "Reduce keyboard a little" says the name the volunteer gave the channel ("Keyboard or piano" is said "keyboard"). Default: the channel name as typed, first capital dropped. Needed: Daniel's preferred spoken names for the catalogue inputs.
- R6-1. Balance target ranges (how far under the main voice each part may sit in worship, praise, prayer, solo keys, choir and speaking). Default: every part between 10 dB under the voice and 1 dB under it, backing voices closer, kit and percussion looser in praise, almost nothing in prayer, keys allowed to lead in solo keys. Needed: Daniel's ears, per moment.
- R6-2. The teaching step asks for each part alone for 8 seconds from the seats. Default: optional, main voice first, skipped parts say Not sure. Needed: Daniel says whether a band can do that, or whether he would rather have each channel soloed at the desk.
- R7-1. Where the words tile sits: shown only while the moment is Speaking, as a fifth full-width tile. Default: that. Needed: Daniel says whether it should also show during prayer or announcements read over music.
