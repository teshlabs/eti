# Etí design v5: Cue card

Status: the source of truth for how Etí looks from round 5 (December 2026). It replaces
docs/design-v4.md (Quiet room), which Daniel judged a reskin rather than a redesign. v4 stays in the
repo as history. The reference pictures are the rendered screens on each branch preview at
`/fixtures/fixtures.html?theme=Dark|Light&w=360|412`, and the three directions this round chose between
are at `/fixtures/directions.html?d=A|B|C`.

What did not change: the screens, the flows and every control in docs/design/v4/inventory.md. The fix
to do, checking, "That helped", the feedback alarm, "What Etí hears", the venue switcher, Show numbers,
and Dark, Light and Match the phone all work as before. This round replaces how each screen is built,
not what Etí does.

## 1. Daniel's three tests, in order

1. Clear at a glance for a nervous volunteer in a dim church.
2. Beautiful.
3. Works every time.

## 2. Three directions, and the pick

Each direction was drawn on the same four screens (Home, Live with a fix, Live with feedback, the
report) in both themes at 360 and 412 px, from one shared data file (apps/web/src/directions), so the
comparison is of design, not of content.

- **A, Cue card.** The fix to do is one large amber card with the biggest words on the screen and a
  drawing of the control moving the right way. Feedback turns the whole page red with the ringing
  frequency in 64 px figures and one palm-sized button. Everything else is quiet warm ink.
- **B, Desk.** An engineer's view: a channel strip with the fader drawn at its position, mono panels for
  every reading, dense and exact. Best for Show numbers, worst at arm's length for a first-timer.
- **C, Notebook.** A running log of cues in a serif and a calm sans, with a terracotta act colour. The
  calmest and the most distinctive, but the act was quieter than the log around it.

Picked: **A**. Against test 1 it is the only one where the act reads from arm's length before a word
is read (one amber shape on the screen, or a red page). Against test 2 it holds in both themes because
the amber and the red are the only colour on a warm, nearly monochrome page. Against test 3 it is the
simplest of the three to build and keep right: one card, one button, no layout that depends on data
length. From B it keeps the mono panels, which now carry Show numbers.

## 3. The rules of Cue card

- **Amber means act, and only act.** `--act` (#ffb23e, with `--onAct` text) fills the cue card and the
  Start listening button. Nothing else on any screen is amber. Primary buttons are solid ink (the text
  colour) so they never compete with the card.
- **Red is the feedback page.** During feedback the page itself is `--danger` with `--onDanger` text,
  a hatched band at the top so it reads by pattern as well as colour, an octagon, the frequency, and
  one inverse button, "I turned it down".
- **Draw the move.** When the fix is a fader, a knob or a switch, the card draws that control and the
  direction of the move (apps/web/src/ui/MoveDiagram.svelte). Physical fixes (move a mic) get no drawing,
  because a drawing of a control would mislead.
- **The amount carries its direction.** "-3 dB" under "Bring it down", never "+3 dB"
  (lib/move.ts signedAmount, tested).
- **Type.** Bricolage Grotesque for words, Geist Mono for readings. Six weights, each with one job:
  400 to read, 500 for readings, 600 for labels and cards, 700 for titles and buttons, 750 for the one
  sentence to act on, 800 for the wordmark. Titles 30 to 36 px, the cue sentence 34 px, the feedback
  frequency 64 px.
- **Colours.** Dark: base #0f0f0e, surface #1b1a18, text #f3eee4. Light: base #f3efe7, surface
  #fffdf9, text #16140f. Green, amber and red keep their v4 meanings (fine, do this now, act now).
  Every pair is tested at 4.5:1 or better in apps/web/src/theme/theme.test.ts, including onAct on act
  and onDanger on danger.
- **Shape.** Cards 18 to 24 px radius, buttons 16 px, 58 px for the main button and 72 px for the
  feedback button. 8 px grid, 44 px touch targets.
- **Show numbers** are panels like a desk's meter bridge: a label per group, rows of plain label and
  mono value with units, a line of detail under a row. Each amount is printed once: the signed amount
  beside the drawing, and no second "Amount" line when the drawing already carries it.
- **One answer at a time.** When Etí cannot hear at all (microphone blocked, no sound, listening
  stopped), the notice is the whole answer and no verdict is shown under it.

## 4. Licences

- Bricolage Grotesque, SIL Open Font License 1.1, apps/web/src/fonts/OFL-Bricolage-Grotesque.txt,
  latin subset from Fontsource 5.3.2.
- Geist Mono, SIL Open Font License 1.1, apps/web/src/fonts/OFL-Geist-Mono.txt.
- The directions and every drawing are made in this repo; no artwork is taken from anywhere.

## 5. Honest gaps

- The contact sheets are taken from the branch preview by hand in a remote browser; `npm run
  test:visual` was not run for this round because GitHub Actions do not run on this account.
- Contrast is measured on the token pairs, not on every rendered pixel.
- No volunteer has used Cue card in a service yet. Daniel's Sunday is the first real test.
