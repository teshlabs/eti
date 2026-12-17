# Etí design v4

Status: the source of truth for how Etí looks, moves and feels, from round 4 (December 2026). It replaces
docs/design-v3.md (Console), which Daniel judged not good enough. v3 stays in the repo as history. The
pictures that matter are the contact sheets in docs/design/v6/contact-sheets, made from the real
screens by `npm run test:visual`.

What did not change: the screens, the flows and every control listed in docs/design/v4/inventory.md.
The "Do this now" answer, checking, "That helped", the full-screen feedback alarm, "What Etí hears", the
venue and setup switcher, and Dark, Light and Match the phone all work as before. This round replaces
the look, not the product.

## 1. Daniel's three tests, in order

1. Easy to understand at a glance, for a nervous volunteer, in a dim church.
2. Beautiful.
3. Works every time: nothing stutters, flickers or breaks.

Banned: the AI-made or templated look (stock blues, decorative gradients, glass everywhere, cards
inside cards, generic icon sets, emoji), and the streaming or media look (album-art grids, carousels,
"for you" feeds, now-playing bars).

## 2. How the leaders decide, and what Etí takes

Nothing below is copied: no layout, colour value, typeface or artwork. Each source taught a way of
deciding, and the decision is what Etí uses.

- **Sonos, brand refresh.** Sonos replaced Helvetica Neue with Aktiv Grotesk because it was "more
  contemporary and ownable", rejected a single permanent brand colour in favour of a rotating
  palette, simplified its language "without music metaphors", and treats illustration as "a
  utilitarian thing" ([Sonos, Brand design refresh](https://www.sonos.com/en-us/blog/sonos-brand-design-refresh)).
  Taken: a typeface Etí can own instead of the default grotesque, plain words over audio jargon, and
  no picture that is only decoration.
- **Dolby, brand design.** Dolby set its system in one humanist geometric face for "sophisticated
  simplicity and humanistic geometry" and wrote "functional design rules" so the brand could be
  "experiential, human, and emotive" without losing order; the vivid mesh gradients are for marketing
  moments, "like mood lighting", not for product chrome
  ([Dolby brand design](https://www.dolby.com/behind-login/mock-pages/dolby-brand-design)). The system
  is a "common vocabulary" with "guided flexibility for discrete solutions"
  ([IDSA on the Dolby brand design system](https://www.idsa.org/?p=11850)).
  Taken: one family of type, written rules that every screen obeys, and no mood-lighting gradients
  inside the product.
- **DTS Sound Unbound.** The home of the app is the two things it does, each opening a page that says
  what it does in a line, and "Explore Spatial Sound" lets you move a dot and hear the effect
  ([DTS Sound Unbound FAQ](https://dts.com/sound-unbound/faq)). Taken: Home leads with the one thing
  to do now; anything explained is explained by doing.
- **Android Automotive, colour for a driver.** Build "from black": greys carry elevation, one accent is
  used sparingly, colour appears only when it adds meaning, white text at night is held back (96%
  opacity, with 88, 72 and 56 percent for lesser text) so it does not glare, and contrast stays at or
  above 4.5:1 ([Android for Cars, Colour](https://developers.google.com/cars/design/automotive-os/design-system/color?hl=en)).
  A volunteer at a mixer in a dim church is closer to a driver than to a reader: eyes on something
  else, glancing down. Taken: the dark theme is built from warm near-black, the text is bone rather than
  pure white, and colour is reserved for meaning.
- **Apple, Dark Mode.** Base and elevated backgrounds (dimmer surfaces recede, brighter ones come
  forward), contrast of at least 4.5:1 and 7:1 for small text where possible, and dark colours chosen
  for the dark, not inverted ([Human Interface Guidelines, Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode)).
  Taken: elevation by lighter surfaces, not by shadows, in the dark theme; each theme's colours are
  chosen on their own.
- **Halation.** Light text on black can blur for people with astigmatism, which is common, and "total
  contrast" can be hard to read ([BOIA, Dark mode and readability](https://www.boia.org/blog/dark-mode-can-improve-text-readability-but-not-for-everyone)).
  Taken: no pure white on pure black; the headline is bone on graphite at about 14:1, not 21:1.
- **Teenage Engineering.** "I set up restrictions when I design"; colours carry the same fixed
  meaning across every product ("If it's orange or red, it means recording") and colour is paired with
  shape so muscle memory forms ([SFMOMA interview with Jesper Kouthoofd](https://www.sfmoma.org/read/stay-curious-stay-naive-an-interview-with-teenage-engineering-jesper-kouthoofd/)).
  Taken: three meanings, never more (good, watch, act now), each always with a word and a shape.

## 3. Three directions

Rendered on Home, Live with a fix, Live with feedback and the report, in both themes, at 412 px, from
docs/design/v6/directions/index.html (pictures in docs/design/v6/directions/pictures).

Each was judged against Daniel's three tests, in his order.

**A. Quiet room.** Warm graphite (Dark) and bone (Light). The accent is the text colour itself, so
the only hues on the screen are the three that mean something: green (fine), amber (watch, do this
now), red (act now, feedback). One typeface, Onest, for every word and number; Geist Mono only for
the engineer's readings behind Show numbers. Pill buttons and chips, soft panels.
- Easy at a glance: the instruction is the biggest, highest-contrast thing on Live, on the one raised
  panel, and nothing else competes with it. Colour appears only where there is news. Passes.
- Beautiful: calm and finished, closer to a hi-fi remote or a Sonos controller than to an app
  template. The warm neutrals avoid both the cold blue-grey of v3 and the black-and-neon of streaming
  apps. Passes.
- Works every time: the alarm keeps a full-screen red tint and 40 px words, readable without glare in
  a dim church. Nothing depends on a gradient, blur or image. Passes.

**B. Desk.** Charcoal with a cue teal accent, uppercase mono labels, segment meters, all type in a
grotesque plus mono. It looks like a console, which an engineer likes, but the nervous volunteer met
a wall of uppercase codes, and the cue teal competed with the green that means "fine". Fails test 1.
Kept from it: frequency labels on the feedback spectrum.

**C. Daylight.** Light-first, a brand purple accent, pastel tiles, rounded grotesque. Friendly, but
the purple competed with the state colours, the lilac and full-red alarm glared in a dark room, and
the pastel tiles drifted toward the templated look on the banned list. Fails tests 1 and 2.

**Chosen: A, Quiet room.**

## 4. The rules of Quiet room

**Colour.** Tokens in apps/web/src/theme/tokens.ts, mirrored in theme.css, tested in theme.test.ts.
- Dark: base #121110, surface #1a1917, raised #252320, line #2f2c28, text #ece6da.
- Light: base #ede8de, surface #f8f5ef, raised #e7e1d6, line #d9d2c5, text #1a1917.
- The accent equals the text colour (a test enforces it, and its chroma stays below 0.1). Primary
  buttons are bone on graphite in Dark and graphite on bone in Light.
- good, warn and danger are the only hues (chroma above 0.25), used only for state: listening and
  fine, do this now, feedback and blocked. Each has a soft tint for backgrounds.
- Every text pair reaches 4.5:1 on base, surface and raised, in both themes (tested).

**Type.** Onest (variable, tabular figures on numbers) for everything, weights 400 to read, 500 to
label, 600 to act on (a test allows only these). Geist Mono for readings behind Show numbers.
Scale: brand 34/38, title 28/32, answer 32/36 (feedback 40/44), card 20/26, body 17/24, small
14/20, label 13/18. Labels are sentence case; no uppercase anywhere.

**Shape and space.** 8 px grid, 20 px page margins and panel padding. Radii 10, 16, 22, 28 for
sheets and dialogs, pills for buttons, chips, segmented controls, steppers and the moment selector.
Panels have a hairline; Light adds a soft lift, Dark has no shadows (a shadow on near-black reads as
dirt). No gradients, no glass, no panels inside panels.

**Live, top to bottom.** Setup name with small green listening bars under it, the moment as a pill on
the right. Then the answer panel: a dot and "Do this now" in amber, the instruction, then Where and
Why under a hairline, then the buttons. Feedback dissolves the panel into a full-screen red tint with
the biggest words in the app. Below: the readings as small meter tiles (label, word, rounded track
with the target zone as a soft green band and the reading as a tick), then the lines, then the foot.
"Calibrate" is said once, as a tile that is itself the way to calibrate.

**Motion.** Only transform and opacity, 150 to 600 ms with one ease-out curve; reduced motion
shortens or removes every animation. Measured on the S21 FE in the self-test screen (item 2).

## 5. Licences

Onest (Fontsource, OFL-1.1) and Geist Mono (Fontsource, OFL-1.1) ship in apps/web/src/fonts with
their licence files. Chivo, Chivo Mono, Bricolage Grotesque and Hanken Grotesk (all OFL-1.1) are used
only by the directions page in docs/design/v6/directions and do not ship.

## 6. Honest gaps

- The directions were judged by me against Daniel's tests from rendered pictures; no volunteer has
  yet used Quiet room in a real dim church. Daniel's first Sunday with it is that test.
- 60 fps is shown by the motion rules and measured in CI on a desktop browser, not yet on the phone.
