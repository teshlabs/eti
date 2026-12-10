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
