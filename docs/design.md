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

## Design rules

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
