# Etí design v3

> Replaced by docs/design-v4.md (round 4, Quiet room). Kept for the record.

Status: this is the source of truth for how Etí looks, moves and speaks. It replaces design v2. The v2
pictures in docs/design/v2 and the v3 proposal in docs/design/v3 are history, not constraints. The
pictures that matter now are the contact sheets in docs/design/v5/contact-sheets, made by
`npm run test:visual` from the real screens. Round 3 (December 2026) replaced the colours and the type
with direction A, Console; section 0 says why. The v4 sheets are history.

Etí is a new identity, not a restyle. Nothing was kept because it existed. The glass cards, aura
blobs, orb and four-palette system are gone.

## 0. Round 3: Console

### What we looked at, and what we took from it

No product below is copied: no layout, colour value, typeface or artwork was lifted. Each taught one
principle, and the principle is what Etí uses.

- **Dolby.** The corporate system is set in a single humanist sans (Avenir, per
  [Dolby's own brand design page](https://www.dolby.com/behind-login/mock-pages/dolby-brand-design)),
  mostly black and white, with colour kept for the product, not the chrome
  ([brand identity](https://dolby.com/es/descubre-dolby/corporate/brand-identity),
  [Dolby Vision guidelines, 2020](https://games.dolby.com/globalassets/games-2.0/logos-and-guidelines-downloads/vision/dolby-vision-brand-guidelines_v01_200507.pdf)).
  Taken: the interface is near-monochrome and the one colour has a job.
- **DTS Sound Unbound.** A settings app whose home is a choice between two things, each opening a page
  that says what it does in a line ([DTS](https://dts.com/dts-sound-unbound/),
  [FAQ](https://dts.com/sound-unbound/faq)). Taken: Home has one main action; everything else is one
  tap behind it.
- **Sonos.** The 2024 rebuild put services and system controls on one customisable home screen and was
  widely criticised for removing features and accessibility in the process
  ([Sonos newsroom](https://newsroom.sonos.com/256429-sonos-unveils-completely-reimagined-sonos-app-bringing-services-content-and-system-controls-to-one-customizable-home-screen),
  [Engadget](https://www.engadget.com/the-rebuilt-sonos-app-focuses-on-getting-you-to-your-tunes-faster-130022601.html),
  [MacRumors](https://www.macrumors.com/2024/05/10/sonos-said-rolling-out-widely-criticized-app-redesign-took-courage/)).
  Taken, as a warning: a redesign must not remove anything that worked. Every control from design v3
  is still reachable; the setup actions moved into a sheet, they were not cut.
- **Teenage Engineering.** Monospaced type for labels and readings across products and documentation
  ([essay by Blake Crosley](https://blakecrosley.com/de/guides/design/teenage-engineering)), and a
  small flush screen where every graphic was redrawn for legibility
  ([OP-1 field](https://teenage.engineering/products/op-1),
  [Thisispaper](https://thisispaper.com/mag/op-1-field-teenage-engineering)). Taken: readings and
  labels in a mono face; words in a sans.
- **Ableton Note.** A phone sketchpad that shows only what has content, for example only the MIDI
  lanes that have notes ([Sound On Sound review](https://www.soundonsound.com/reviews/ableton-note)).
  Taken: Live shows no empty tiles. While nothing plays, "What Etí hears" is one calm line.
- **Meter bridges and mixer screens.** LED meters run green for nominal, yellow above, red at peak,
  and the best are readable across a dark room
  ([RME meter colour reference](https://docs.rme-audio.de/12mic/021-4r_meter_to_db/),
  [a 51-segment DIY meter bridge](https://www.beis.de/Elektronik/AMBM/AMBM.html)). Taken: status
  colours follow that convention (good green, warning yellow, danger red), always with a word and a
  shape; labels sit under hairline rules like the legend strip on a console.
- **Tuners.** Peterson's strobe app shows note, octave and cents at a size meant to be read from across
  a room, with a full-screen mode ([iStroboSoft](https://apps.apple.com/us/app/id308296029),
  [MusicRadar review](https://www.musicradar.com/reviews/guitars/peterson-istrobosoft-hd-466285)).
  Taken: the one instruction is the biggest thing on Live, and danger takes the whole screen.

### Three directions

Rendered on Home, Live with a fix, and Live with feedback, in both themes, from
`docs/design/v5/directions/index.html` (pictures beside it: `A-dark.png` to `C-light.png`, `all.png`).

| | A. Console | B. Bench | C. Paper |
| --- | --- | --- | --- |
| Ground | warm near-black #0e0d0b, paper #f3efe6 | graphite #0c0d0d, grey-white | ink #0a0a0a, cream |
| Act now | signal orange | teal | magenta |
| Type | Archivo with IBM Plex Mono | IBM Plex Sans and Mono | Space Grotesk and Space Mono |
| Surfaces | space and hairline rules | 1 px modules | space, very large type |

Judged against Daniel's three tests and the ban list:

- **Easy to understand.** A and C both lead with one instruction. C's 44 px type wraps "Bring the
  keyboard down a little" over three lines at 360 px and pushes the buttons below the fold. B's
  modules put the instruction in a box inside the page, which reads as a card and adds an edge that
  says nothing. A keeps the instruction to two lines with where, how much and why under it.
- **Good to look at.** A looks like audio equipment: warm black, a legend strip, mono readings. B
  looks like a developer tool. C looks like an editorial site, and its magenta and pill buttons are the
  closest of the three to a streaming app, which is on the ban list.
- **Works every time.** Orange on near-black is visible in a dim hall and does not read as a link (no
  default blue). In A the danger red is pushed toward crimson so it is told apart from the orange by hue
  as well as by the word and the octagon; a test (`theme.test.ts`, "the accent") keeps the two at least
  15 degrees apart and the accent out of the blue range.
- **Ban list.** No default blue (A, B, C), no gradients (the first draft of the feedback stripe used a
  repeating gradient and was replaced by a flat bar), no glass, no emoji. Cards in cards: B fails it.
  Streaming-app look: C comes nearest.

**Chosen: A, Console.** It passes every test and every ban, and it is the only one of the three a
church sound volunteer would take for a piece of their own equipment.

### What changed in the app

- Colours in `tokens.ts` and `theme.css` (both themes, contrast-tested). The accent is now only for the
  thing to act on: the primary button, "Do this now", the arrows in Learn. Selection (chips,
  segmented controls, toggles, tabs, steps, the ticked row), progress and the listening bars moved to
  the text colour.
- Type: Archivo 400/600/700 for words, IBM Plex Mono 400/600 for readings and labels (`.num`,
  `.t-label`). Both OFL, files in `apps/web/src/fonts` with their licences.
- Corners 6/8/12 px instead of 8/12/16; tiles and notices are rules, not boxes. The danger button is
  solid.
- Home: the venue name first and large, with a chevron that opens a venue and setup sheet (switch
  venue, pick a setup, add, rename, copy, delete). One main action under it.
- Live: one large instruction with Where and Why in a legend grid; "Checking" with a progress bar and
  how long; a tick or a diamond for the result; "What Etí hears" as rows with how sure, surest first;
  no tiles while nothing plays; feedback takes the whole screen with a red top bar, an octagon and one
  button, "I turned it down"; "Hold the phone still" is said once; "Ears" became "Loud for how long";
  battery saving stops motion instead of greying the screen; "Why Etí says this" opens the numbers in a
  sheet.

## 1. What I studied, and what it taught (v3)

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

Families (round 3): Archivo for words, weights 400, 600, 700; IBM Plex Mono for readings and labels,
weights 400 and 600. Both latin subsets, both OFL. (Design v3 used Inter alone.)

| Role | Size / line | Weight | Used for |
| --- | --- | --- | --- |
| Brand | 40 / 44 | 700 | the word on welcome and the answer on Live |
| Title | 28 / 34 | 700 | a screen title |
| Card | 20 / 26 | 600 | a card or row group title, a tile word |
| Body | 17 / 24 | 400 | text and controls |
| Small | 14 / 20 | 400 | secondary text, details |
| Label | 12 / 16 | 400 mono | spaced capitals over a group, the label on a number |

Six sizes, no others. The reason for a small scale: a volunteer reads one thing at a time at arm's
length. Changing numbers (levels, counts, times) always use tabular figures (`font-variant-numeric:
tabular-nums`, class `.num`, set in the mono face). A test fails if any component uses another weight.

## 3. Colour

Two themes, designed from scratch: **Dark** (default, for dim churches) and **Light** (daytime and
bright rooms). Profile offers Dark, Light and Match the phone. One accent per theme means "act on
this" and nothing else: the primary button and the instruction to act. Selected states use the text
colour (round 3). Good, warning and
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
- Fonts load from the app bundle; there is no fallback tuning for phones without Archivo beyond the
  system UI face.
