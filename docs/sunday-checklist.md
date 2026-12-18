# Sunday checklist: what only your ears can settle

Take this to one service. Each item says what Etí does now, what to listen for, and leaves a line
for your answer. Write the answer in your own words; a later run folds it into the code and the
tests and drops the word "provisional" from that number.

Set up first: Etí on Live, phone where the congregation sits, Developer mode on so the readings
show. If you can, record the XR18 multitrack at the same time (item 4 of the handoff uses it).

## The five sound questions (from docs/engine-audit.md)

1. Tone shape (packages/engine/src/tone.ts).
   Etí calls a room balanced when the bands sit near Boom +3, Warmth +2, Body 0, Clarity -2,
   Air -8 dB, within 4 dB. During a song you think sounds right, open Developer and note the five
   numbers it shows.
   - Do they sit inside 4 dB of the target? If not, which band is off and by how much?
   - Answer:

2. Loudness per moment (packages/engine/src/targets.ts).
   Speaking 70 to 82, worship 78 to 90, praise 82 to 94 dB(A), never above 95.
   - Is "praise up to 94" too hot for your hall? Where would you put each top and bottom?
   - Answer:

3. Balance at the mixer (packages/engine/src/targets.ts, balance ranges).
   In music the band sits between 10 dB and 1 dB under the main voice; backing voices 9 to 2 under;
   in speaking the band is at least 18 dB under.
   - When the mix sounds right to you, does Etí stay quiet? When it tells you to move a fader,
     do you agree?
   - Answer:

4. Quiet floor (packages/engine/src/ambient-floor.ts, QUIET_GAP_DB = 6).
   A stretch counts as quiet only when the quietest 5 percent sits more than 6 dB under the middle.
   With fans or a generator running all service, the gap may never reach 6 dB.
   - Note the "room floor" reading during prayer and during the sermon. Is 6 dB the right gap
     for your room?
   - Answer:

5. Echo words (room readout).
   Low under 0.7 s, Medium to 1.2 s, High above.
   - Does what Etí calls your hall match how echoey it feels to you?
   - Answer:

## The 63 Hz bass build-up

A bug stopped Etí from ever reporting a build-up at 63 or 79 Hz. It is fixed (room.test.ts,
"finds a bass build-up on the lowest bands"), so rooms that used to read "none found" may now
show a bass build-up near 63 Hz.

- Run the room check once with the system on and nothing playing, then once during a song.
- If it reports 63 Hz: walk to the spot where you sit and to the back wall. Is the low end
  heavier there? Does cutting 63 Hz on the main EQ by 3 dB sound better or thinner?
- Answer:

## Other numbers still marked provisional

Listen for these if they come up; no need to test each one on purpose.

| Where | What it does now | Question |
| --- | --- | --- |
| ambient-floor.ts, MIN_FLOOR_FRAMES | Waits 10 s of room before claiming a floor | Did the first reading land on a loud moment? |
| situation.ts, HANDLING_THUMP_HOLD_SECONDS | Keeps "hold the phone still" up 3 s after a thump | Too long or too short? |
| knowledge phrases.ts, faderFeel | 2 dB = a fingertip, 4 dB = a thumb, 7 dB = two fingers, more = a third of the travel | On the XR18 app the moves are in dB, so check this on any analog desk you meet |
| knowledge relevance.ts | Speaking: voice first. Music: lead voice, then balance, then tone. Prayer: voice, then hiss and hum | Did the first card Etí showed in each moment match what you would fix first? |
| ml interim.ts and recognise.ts | Moment and instrument rules from sound classes, until the trained heads replace them | Which moments did it name wrongly, and when? Use "That's wrong" on the card |
| ml-worker.ts | Uses Church Bench figures when present, otherwise the rules | Nothing to listen for; it follows the row above |

## After the service

- In About, "Share what was wrong" sends the That's wrong notes (Etí's words and the moment,
  never sound).
- In Developer, "Review the advice" holds the 57 situations and 50 problems; "Share my verdicts"
  exports them. Running `npm run review-apply -w tools/replay -- verdicts.json` folds them into
  docs/eval.
- Send this page back with the answer lines filled in.
