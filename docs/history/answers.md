# Answers to docs/questions.md

Written 10 December 2026, from Daniel's answers and decisions made with him in chat.
Each number matches docs/questions.md. Read this file before changing any of these
behaviours.

## How to read this

Daniel's direction: build first with the best-reasoned defaults, then refine everything
in field testing. So most numbers below are decisions to build with, not values checked
by ear. Anything marked **(field)** gets tuned once testing starts, and does not block
building. Do not ask about these again before testing; build with them.

Three rules from Daniel that apply everywhere:

- **Plain words, the way a volunteer talks.** "Reduce piano a little", "Bring up the
  main (house) a little", "Increase the gain on main voice". Plain verb, the instrument
  name, a relative amount. Numbers (dB, Hz) stay one tap away for engineers.
- **Fast.** Hearing a change takes seconds, not tens of seconds. Feedback never waits.
- **Intelligent, not a flowchart.** The bank stays deterministic for safety, but what
  comes next is decided by what the congregation should be hearing at that moment, not
  by fixed order or the alphabet (see 12).

## Phase 2: Room

1. **Mixer profiles.** Replaced by the mixer families work (the 10 Dec request: analog
   families, Behringer/Midas digital, Allen & Heath digital, Yamaha digital, PreSonus
   and Soundcraft digital, and an "Other" fallback). Profiles stay `verified: false`
   until checked on a real desk. The XR18 is checked first, since Daniel mixes on one
   every Sunday. **(field)**
2. **Sweep loudness.** Keep half of full scale. Add one line before the sweep: start
   with the fader low and raise it until the tone is clearly louder than the room.
   **(field)**
3. **Echo wording.** Keep High above 1.2 s and Low under 0.7 s. **(field)**

## Phase 3: Recognise

4. **Loudness ranges per moment.** Keep the current ranges, but mark them in
   `packages/engine/src/targets.ts` as provisional and not measured. They came from
   general practice, not from a source or a room. The two fixed points are 95 dB(A) as
   Etí's hard ceiling and long-term exposure limits for ear safety. The middle values
   get replaced from Daniel's Decibel X readings during testing. **(field)**
5. **Notices or sermon.** Drop the split. All talking becomes one moment, "Speaking",
   with the range 70 to 82 dB(A). Remove the 4-minute rule and the `announcements`
   moment from the moment tracker, its tests, targets, the Live switch and the report.
6. **Prayer.** Keep the current guess. Also count loud prayer by many voices together
   over keys or music as prayer, because that is common in Nigerian churches. **(field)**
7. **Rows that cannot judge.** Keep the rows and keep "Not sure". Do not hide them.
   Daniel cares most about balance (keys buried, drums too much, one sound covering
   another), so per-instrument balance from one phone becomes a main task. See the note
   at the end.
8. **Labelling.** Daniel labels first, starting with his own church. Two more churches
   come from the pilot. Consent rules unchanged. Not needed to keep building.

## Phase 4: Advise

9. **Problem bank review.** Keep the drafts and build with them. Review happens in
   testing. **(field)**
10. **Evaluation situations.** Daniel's answers come during testing. For the four
    disagreements, build with these:
    - e19, choir unclear with warmth high: cut the choir mics first. Fix at the source
      before the main EQ.
    - e31, bass guitar rumbling: turn the bass guitar down first, not the sub. Source
      before system.
    - e43, low howl from the stage monitors: turn that monitor send down. It is the
      fastest move the volunteer can make from the desk.
    - e56, speaking with ears high and a harsh voice: turn the main down first. Ear
      safety comes before tone (see 12).
11. **Problems one phone cannot measure.** Keep them all in the bank. The balance ones
    (one instrument dominating, drums dominating, guitar or violin lost, backing vocals
    over the lead, talking drum level) move to the front of the work list. See the note
    at the end.
12. **Priority.** Not alphabetical. The order:
    1. Feedback, always first.
    2. The system breaking up (distortion or clipping in the PA).
    3. Too loud for ears.
    4. After that, rank by what the congregation should be hearing right now. When
       someone is speaking, the voice comes first: is it clear, loud enough, not harsh.
       In worship, praise or choir, the lead voice comes first, then the band in
       balance, then tone. Scores are weighted by moment relevance, so the same problem
       can rank differently in a sermon and in praise. When two problems tie, the one
       closer to what the congregation should be hearing now wins. When online, the
       reasoner may reorder within the bank's fixes, as the plan says.
13. **How long a problem must last.** Shorter. Feedback stays on its own sub-second
    tracker. Distortion: 2 s. Ear safety and level: 5 s. Tone, balance and low end:
    6 to 8 s. One loud note or a single drum fill must still not trigger a fix; check
    that with the replay tests. **(field)**
14. **Fader and knob words.** Use Daniel's style: plain verb plus instrument plus a
    relative amount. For example "Reduce piano a little", "Bring up the main (house) a
    little", "Increase the gain on main voice a little", "Cut some low on keys". Never
    clock positions by default. Analog knobs get relative words ("turn it down a
    little"). Digital desks may add the dB figure after the words. Exact numbers sit one
    tap away.
15. **Pause after a change.** Feedback never waits for a pause or a check in progress.
    For other fixes, check the result 6 to 8 seconds after "I did it" (6 s for small
    moves, 8 s for faders and moves of 3 dB or more), then go straight to the next
    suggestion. Replace the 20-second cool-down and the 15-second check window.
    **(field)**
16. **Reasoner and spending.** No spending decision for now. Testing runs on Daniel's
    existing API credit, and the money question waits until launch. Keep the per-address
    rate limit and Turnstile, because they stop strangers from using the key; that is
    security, not budget. Keep the cap code but set it generously from config. Daniel
    sets the secrets in Cloudflare when the Worker is deployed for testing.

## Phase 5: Remember

17. **Next Sunday's list.** Keep the rules. Add balance lines once balance can be
    measured. **(field)**
18. **What counts as a good service.** Keep the cut-offs. **(field)**
19. **Short services.** Keep one minute.
20. **Left running.** Keep 6 hours.
21. **Prayer and "Waiting for the music".** Keep working through prayer. "Waiting" is
    only for silence or crowd noise. Update the States screen to match.
22. **"Can't hear anything".** Keep the state and the wording.
23. **Setups, not one church name.** Daniel wants several saved setups: for example
    "Main church", "Youth hall", "Branch". Each keeps its own inputs, mixer, gear, room
    measurement and history, and Home switches between them in one tap. Build setups on
    the phone now. Accounts with sign-in and syncing setups across phones come later
    (accounts are outside version 1 in docs/plan.md, so add them to docs/later.md). Keep
    the storage shape easy to sync later.
24. **Share.** The share sheet is enough.

## Phase 6: Android

25. **Stop on the notification.** Yes, add a Stop button to the "Etí is listening"
    notification.
26. **Battery.** Keep the wake lock. If the S21 FE goes over about 8% an hour, lower the
    meter updates from 10 to 5 a second first. **(field)**
27. **Release signing.** Daniel makes the key when a release is needed. Debug APKs keep
    going until then.
28. **Version names.** Keep `0.0.0-debug.N` and tag names for releases.
29. **Usage numbers upload.** No upload. Nothing leaves the phone unless the volunteer
    shares it.
30. **App icon.** Use the current Etí logo that the web app already uses (white mark on
    black, `apps/web/public/icon*.png` and `icon.svg`). Do not redesign it. Replace the
    standard Capacitor icon with it.
31. **Notification permission.** Ask for it, but do not insist. Listening works without
    it.

## After the code review

32. **Who may call the reasoner.** Turnstile plus the limits are enough for testing. Add
    Play Integrity at Play Store launch (Phase 7).
33. **Turnstile widget.** Daniel creates it and sets `TURNSTILE_SECRET` when the Worker
    is deployed for testing.
34. **Retry time for a failed fix.** Keep 15 minutes or a moment change. **(field)**
35. **Couldn't tell.** Keep 4 dB. Wording: "Couldn't tell. The music changed while Etí
    was checking." **(field)**
36. **Loud rooms and clipping.** Keep the set: feedback, too loud, distortion and ear
    safety still run while clipping; balance and tone wait.

## Note: balance from one phone

Daniel's main wish after feedback is balance: hearing the keys when they should be
heard, drums not too much, one sound not covering another. One phone in the seats
cannot read each channel's level directly. Treat that as a central engineering problem,
not a later idea. Start with what we can measure: instrument presence from the
recogniser, combined with each instrument's main frequency range in the mix and how
that range changes when the volunteer moves that channel. The "I did it" check is a
natural way to learn this: each move shows how much one channel contributes. Say "Not
sure" whenever confidence is low, as now.

## Still open

- Daniel had one more change in mind on 10 December and has not remembered it yet.
