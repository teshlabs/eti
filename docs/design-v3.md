# Etí design v3

Status: this is the source of truth for how Etí looks, moves and speaks. It replaces design v2. The v2
pictures in docs/design/v2 and the v3 proposal in docs/design/v3 are history, not constraints. The
pictures that matter now are the contact sheets in docs/design/v4/contact-sheets, made by
`npm run test:visual` from the real screens.

Etí is a new identity, not a restyle. Nothing was kept because it existed. The glass cards, aura
blobs, orb and four-palette system are gone.

## 1. What I studied, and what it taught

How I did this, stated plainly: I worked from what is publicly visible in the apps and hardware of
Dolby, DTS, Sonos, Teenage Engineering, Ableton Note and serious mixers and analysers (Yamaha and
Behringer digital desks, RTA and level-meter displays), from my own knowledge of them. I did not copy
a logo, asset, colour value or layout from any of them. The principles below are what I took away.

1. **Instruments are dark and quiet, and one thing glows.** Studio and stage gear works in dim rooms.
   The surface recedes; the one live thing (a level, a mode, a warning) carries the colour. So Dark is
   the default, with a single accent, and everything else is neutral.
2. **Numbers are the interface, and they do not wobble.** Meters and counters on good gear use
   fixed-width digits and strong weight. Etí uses tabular figures for every changing number and never
   lets a value change the width of its neighbour.
3. **Level is shown as a row of segments, not a smooth gradient.** Segmented bars read at a glance
   from across a room, and look like the thing a volunteer already knows from the desk. The listening
   indicator and the level meter are segment rows.
4. **State is a word and a shape, never only a colour.** Hardware prints PEAK next to the red light.
   Etí prints the word with every good, warning and danger, and draws a shape with it.
5. **Density has a reason.** Teenage Engineering and Ableton Note are dense where the hands are and
   empty everywhere else. Etí is large and sparse on Live (one answer, one action) and compact on
   setup lists.
6. **Controls have weight.** A press visibly moves (a small, fast shrink) and answers on the first
   frame. Nothing waits on a network or a layout.
7. **Flat beats glossy.** Instruments use flat planes, hairlines and one raised level. No blur, no
   gradients, no shadows that pretend to be glass.
8. **Motion explains, then stops.** Springs for things that move because a finger moved them;
   short fades for things that appear. Nothing loops except the listening indicator, and that one is
   calm and pauses when the phone is hidden.

Daniel's three tests (it feels like an instrument, it is obvious in a dim hall, it is calm under
pressure) decided every choice below, in that order.

## 2. Type

Family: Inter, latin subset, three weights only: 400, 600, 700. One family keeps the app fast and the
numbers consistent.

| Role | Size / line | Weight | Used for |
| --- | --- | --- | --- |
| Brand | 40 / 44 | 700 | the word on welcome and the answer on Live |
| Title | 28 / 34 | 700 | a screen title |
| Card | 20 / 26 | 600 | a card or row group title, a tile word |
| Body | 17 / 24 | 400 | text and controls |
| Small | 14 / 20 | 400 | secondary text, details |
| Label | 12 / 16 | 600 | capitals over a group, the label on a number |

Six sizes, no others. The reason for a small scale: a volunteer reads one thing at a time at arm's
length. Changing numbers (levels, counts, times) always use tabular figures (`font-variant-numeric:
tabular-nums`, class `.num`). A test fails if any component uses another weight.

## 3. Colour

Two themes, designed from scratch: **Dark** (default, for dim churches) and **Light** (daytime and
bright rooms). Profile offers Dark, Light and Match the phone. One accent per theme means "act on
this" and nothing else: the primary button, the selected state, the live bars. Good, warning and
danger are separate hues, each always shown with a word and a shape.

Tokens (the names are the contract; values are in `apps/web/src/theme/tokens.ts` and are mirrored in
`theme.css` by a test): base, surface, raised, line, text, dim, faint, accent, onAccent, accentSoft,
good, warn, danger, goodSoft, warnSoft, dangerSoft, track, scrim.

Contrast is a test, not a hope (`theme/theme.test.ts`): every text colour on base, surface and
raised, and on the soft tints it sits on, is at least 4.5:1; every control outline and track against
what is behind it is at least 3:1, in both themes.

Migration: Bone and Mono (the old dark themes) become Dark; Paper and Linen (the old light themes)
become Light. A saved choice of "follow the phone" stays. Tested in `theme.test.ts` and applied by the
no-flash script in index.html before first paint, so nobody sees a flash of the wrong theme.

## 4. Space and layout

8 px grid (steps 4, 8, 12, 16, 24, 32, 48). Margins are 16 px on phones. Screens are built for 320
to 430 px wide first. On a tablet or desktop the content is a centred column at most 480 px wide; the
tab bar and action bar are docked across the whole width and keep their content in the same column.
The top inset is applied once, by the shell. Touch targets are at least 44 by 44 px; the contact-sheet
test measures every control on every screen at 360 and 412 px and fails below that.

## 5. Components

One library in `apps/web/src/ui`, shown whole on `#/design-check` (`ui/Gallery.svelte`) and
photographed in the contact sheets. States every interactive component has:
rest, pressed (a 0.98 shrink on the first frame), focused (a 2 px accent ring), disabled (dimmed, no
press, no haptic), loading (the label stays, a bar runs, the tap is ignored so it cannot send twice)
and error (a word and a shape, announced to a screen reader).

Button (primary, secondary, quiet, danger; large, medium, small), IconButton, Chip (outline, selected
with a tick, counted, fixed), Toggle (always says On or Off), Segmented, Stepper, TextField (label,
hint, error, trailing action), ListGroup and ListRow, SectionHeader, TopBar, TabBar, ActionBar, Sheet,
Dialog, Toast, Banner (info, good, warn, danger), State (empty, loading, error), Steps,
ProgressBar, LevelMeter, RoomStrip, Listening, Hearing, Mark, Icon.

## 6. Motion

One spring system (`ui/spring.ts`, `ui/motion.ts`). Every motion has a purpose:

| Motion | Purpose | Kind |
| --- | --- | --- |
| Press shrink | the finger was felt | transform, 150 ms |
| Push and pop between screens | where you went | spring, transform and opacity |
| Tab switch | which tab is now live | short fade |
| Sheet and dialog rise | something is on top of the screen | spring |
| Word swap | a judgement changed | cross-fade |
| Count up | a number changed | tabular figures, no layout shift |
| Room strip mark | the reading moved | transform, 600 ms ease |
| Listening bars | Etí is listening | rise and fall with the room, idle breathing |
| Check progress | a fix is being checked | the bar fills over the real window |
| Toast | something was saved | rise, then fade after 3.2 s (6 s for an error) |

Only transform and opacity animate, so the compositor does the work. Every motion can be interrupted
by the next input and settles from where it is. With "reduce motion" on, movement becomes a short
fade (`motion.test.ts`, `spring.test.ts`).

## 7. The instrument

- **Listening.** One living indicator: a row of thin segments that rise and fall with the room's
  levels, and breathe slowly when nothing is playing. It is the only thing that moves while the screen
  is at rest, and it pauses when the phone is hidden.
- **A judgement.** A tile with a label, one plain word ("Voice is buried") and a strip showing where
  the reading sits against its target zone. Off-target tiles get a warning shape and a warm word.
- **Do this now.** One card, one accent button, the instruction in the largest type on the screen,
  and the exact knob. While feedback rings, everything else dims and says it waits.
- **It worked.** After "I did it", a progress bar runs for the real check window, then the answer
  shows a tick shape and says whether it is better, or a warning shape and that it is not.
- **What Etí hears.** A strip of chips at the depth Etí is sure of. "Not sure" is dashed and quieter
  so it never looks like a claim.

## 8. Brand

The ear mark appears in four places: launch, sign-in, Home and beside the listening indicator on the
welcome screen. It is a mark in a raised tile, never a watermark or a decoration.

## 9. Words

Plain, calm, short. The volunteer's words, not an engineer's: "the voice is buried", not "speech
intelligibility is low". Say what to do, never what broke ("Use at least 8 characters"). One idea per
sentence. No exclamation marks, no jokes under pressure. The same message for a wrong password and an
unknown email. Numbers get a unit and a plain word beside them. No emojis anywhere.

## 10. Honest gaps

- The research in section 1 is from my own knowledge of those products, not a new survey of them.
- Contact sheets are made in Chromium on Linux. They have not been compared on a real phone.
- Android system-bar colours need the next APK (docs/native-batch.md).
- Fonts load from the app bundle; there is no fallback tuning for phones without Inter beyond the
  system UI face.
