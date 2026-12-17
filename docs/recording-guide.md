# Recording a service for replay tests

Phase 1 is judged on recorded services: the feedback tracker must raise no false alarm
over two full services, and must catch a deliberate ring. These notes say how to record
them so the tests mean something.

## Before

- Get permission from the pastor or media head. These recordings contain the
  congregation's voices. They stay on your phone and in a private place; they are never
  committed to the repository and never published (plan section 9).
- Charge the phone or plug it in. Recording a two-hour service uses about 700 MB, so check
  the "Room left on this phone" line in the app shows several GB.
- Use the same phone and the same browser (Chrome) that you will use in the app.

## Placing the phone

- Put it where the congregation sits, about two thirds of the way back, at seated head
  height (a bag strap on a chair back or a small stand), not on the floor and not in a pocket.
- Microphone end pointing at the stage, not covered by a case, hand or cloth, with a clear
  line to the speakers.
- Same place for the whole service, and the same place the next Sunday. Do not touch it
  while recording.
- Keep it off a speaker cabinet or a wall where bass builds up.
- Screen on and app open: the web app cannot record with the screen off.

## Recording

1. Open the app, tap Start listening, check all three processing lines say Off.
2. Choose "Full service" and tap Start recording before the first song. Stop after the
   last item. The app keeps the screen awake while recording.
3. For the ring test, at soundcheck choose "Feedback ring test", start recording, and
   raise one vocal mic gain slowly until it rings once for about 2 to 3 seconds, then pull
   it down. Do this once, with the person at the mixer ready to cut it. Stop recording.
   Write down the mic and the time it rang.

## File names

The app names files for you, so do not rename them:

    eti_2026-12-13_1015_service_p1of4.wav
    eti_2026-12-13_0930_ring-test_p1of1.wav

That is date, start time (phone's local time), what it is, and part number of total parts.
A long service is split into 30 minute parts so each file is small enough to save; keep all
parts together. If a service shows "p1of4" you should end up with four files.

## After

- Tap Share on each part and pick Google Drive (see `docs/recordings.md`). Keep the files until the replay tests have used them.
- Delete the recording from the phone once all parts are in Drive.
- Send the notes with them: which church, which hall, what the phone was placed on, and
  anything that rang or went wrong during the service and when.
