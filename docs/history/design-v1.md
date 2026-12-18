> Replaced by docs/design-v2.md on 12 Dec 2026. Kept for history; where the two
> disagree, design v2 wins.

# Etí screen design

The approved screens live in `docs/design/` as HTML design files, one per screen. They
are the reference for layout, wording and states. Build the Svelte screens to match
them; do not copy their markup, which uses a design-tool format (`<x-dc>`, `{{holes}}`,
`sc-for`). Links inside them point to `Main.dc.html`, which is `Live.dc.html` here.

## Screens and the phase that builds them

| Screen | File | Built in |
| --- | --- | --- |
| Home: the church, start soundcheck or listen now, last Sunday's tips, past services | `Home.dc.html` | Phase 5 (shell in 0) |
| Setup: what you have, counts per input and speaker | `Setup.dc.html` | Phase 2 |
| Mixer: brand, model, gear around the mixer, channel labels | `Mixer.dc.html` | Phase 2 |
| Soundcheck: phone check, learn the room in 3 passes, what it found | `Soundcheck.dc.html` | Phase 2 |
| Live mode: status chips, moment switch, verdict, Fix now, safety meters, low end, voices, band, tone, words and ears | `Live.dc.html` | Meters in 1, moment in 3, Fix now in 4 |
| Tap to learn: what it means, why it matters, where the control is on your mixer | `Learn.dc.html` | Phase 4 |
| After-service report | `Report.dc.html` | Phase 5 |
| When something goes wrong: every failure message | `States.dc.html` | Phase 5 (each state as its feature lands) |

## Principles (rework, awaiting Daniel's approval)

These replace the older design rules where they conflict. The approved screens in
`docs/design/` stay in place until Daniel approves the new ones; the new screens are
screenshots in `docs/design/rework/`.

- **One answer per screen**, in the largest type on the screen: 30 to 34 px semibold.
- **Hierarchy by size and space,** not boxes inside boxes. Fewer cards, more air, hairline
  rules between sections.
- **Colour has meaning or is absent.** Orange `#ff5a1f` appears only when the volunteer
  must act. A screen with nothing to do has no orange on it. A switch is light, not orange.
- **Words before numbers,** and numbers behind one switch, "Show numbers", which is
  remembered on the phone. An engineer turns it on once and keeps it.
- **No decorative motion.** A bar moves only as fast as the meter's own ballistics, so
  movement always means sound. The listening line after "I did it" is still.
- **Accessibility:** 44 px touch targets, 4.5:1 contrast, safe at large text sizes, and the
  word always carries the meaning, never colour alone.
- **Type:** Familjen Grotesk 400 and 600, self-hosted. Labels 13 px, body 15 to 16 px.
  Tabular figures for every number.
- The logo mark is the white mark on black, unchanged; it sits at 22 px at the left of the
  slim bar and on Home.

### Colour rule

Orange asks for an action, and only these three places use it: the answer text when it asks the
volunteer to do something, the "I did it" button, and the Feedback watch line when it needs
action. A tile word is a reading, not a request, so it is never orange; an off-target word is
told apart by weight. While the room rings or the sound breaks up, the four tiles and the Ears
line step back (opacity 0.6, still over 4.5 to 1) with the note "Other readings wait until the
ringing stops." (or "until the sound stops breaking up."), so only one thing asks for a move.
This is tested in `apps/web/src/Live.test.ts`.

### The screens

- **Live:** a slim bar (mark, setup name, the moment, a listening dot; tap the moment to
  correct it), then the answer ("Sounding good.", "Reduce piano a little.", "Feedback. Turn
  down the main voice now.", "Waiting for the music.", "Hold the phone still."), the where
  line and "I did it" and "Show me where". After "I did it": "Listening for the change", then
  the result in words. Four tiles (How loud, The voice, The band, The low end), then the Ears
  line and the Feedback watch. With Show numbers on: LAeq over 1, 10 and 60 minutes,
  short-term loudness, dB(A) and dB(C), the third-octave curve against the target, feedback
  candidates with pitch and growth, and the confidence.
- **Home:** the current setup, one main action (Start listening, or the room check when it
  has not been done, which is then the orange one), Next Sunday, past services, and the
  setups with their actions as plain links.
- **Setup:** one step per screen (What you have, Your mixer, Room check) with a way back.
- **Mixer:** kind of mixer, then family, then the channel map.
- **Fix card, Learn, Report, States, About:** the same type and spacing; the Report headline
  uses the answer style.

## Earlier design rules (kept where they do not conflict)

- Colours: background `#0e0e0c`; panel `#1a1a17`; text `#ecebe6`; dim text `#b4b1a9`;
  rules `#2c2c28`; stronger borders `#3d3d37` and `#4a4a44`; accent `#ff5a1f` only for
  something that needs action (too loud, too quiet, feedback rising, the active fix).
- Type: Familjen Grotesk 400 and 600, self-hosted. Sentence case. Body 15 to 16 px,
  labels 13 px, headings 18 to 28 px.
- Layout: phone first at 390 px wide, 20 px side padding, 16 to 18 px gaps, 14 px card
  radius, hairline rules between sections. Screens scroll; the most important content
  is at the top.
- Meter rows: name and a plain status word (Good, Too quiet, Too loud, Not playing) on
  one line, then a bar with a shaded "right" zone. Colour is never the only signal: the
  word always says it.
- Touch targets at least 44 px. Text contrast at least 4.5:1.
- Words: plain, short, no jargon on the main screens. Numbers live one tap deeper.
- No pop-ups or alarms during a service. Everything updates in place.
- No emojis, gradients or decorative motion.

## Truth rules for numbers (Show numbers)

Etí shows what the mic actually hears, with nothing hidden or made up.

1. Meters and the spectrum show the measured signal after only DC and sub-20 Hz removal and the calibration offset if there is one. Smoothing is only the stated meter time constants, and each is labelled ("slow, 1 s").
2. No masking model lowers or hides a reading. Clarity words describe what listeners hear; raw band levels stay under Show numbers.
3. Every number says calibrated or relative, its weighting (A, C or Z) and its time window. Without calibration levels are dBFS and the panel says "phone not calibrated". Loudness is "LU, relative", never LUFS.
4. Band levels sum the energy across each band. Below the lowest band the analysis resolves, the panel says "not reliable on this phone".
5. Below 100 Hz readings are marked "approximate on a phone mic" and are never boosted.
6. What cannot be measured shows "--" and the reason.
7. The raw view never turns off. With nothing playing the panel is headed "Room noise".

States are rendered by `npm run build:fixtures` (apps/web/fixtures.html, never deployed). Screenshots at 390 px are in docs/design/rework/ and are named after the state shown. Not yet rendered there: Live good, fix and checking (they need a running gate), Soundcheck, Teach, Learn, Report and States.
