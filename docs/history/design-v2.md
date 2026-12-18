# Etí design v2

Approved by Daniel on 12 Dec 2026. This replaces the look in docs/design.md and
docs/design/. Where they disagree, this file wins. The goal is an app that
feels native, calm and quick: one answer at a time, read at a glance, with
"Show numbers" kept for engineers.

Scope: this is a front-end change only. Every function and feature keeps working
exactly as it does today; only the user interface changes. See the prompt in
docs/prompt-design-v2.md for the full rule.

## 1. What is the truth

Three things together define the design. Build to all three, exactly.

1. **Reference pictures.** `docs/design/v2/reference/<Theme>/<Screen>.png`.
   They are 780 x 1688 px: a 390 x 844 CSS px phone at device pixel ratio 2.
   There are 24 of them, every screen in all four themes, plus `Themes.png`.
2. **Source markup.** `docs/design/v2/source/*.dc.html`. These are the exact
   elements, inline styles, sizes, radii, gaps, paddings, weights and keyframes
   behind the pictures, in the Graphite and bone theme. Ignore the design-tool
   wrappers (`x-dc`, `helmet`, `sc-for`, `sc-if`, `dc-import`, `{{ }}` holes,
   the `DCLogic` class): they are template plumbing. Port everything else as it
   is.
3. **Tokens.** `docs/design/v2/tokens.json`, also in section 3 below. In the
   source markup, a colour literal that equals a Bone token is that token.
   Never hardcode a colour in a component; always use the token.

Every number in the source is intentional: do not round, "tidy", or swap
anything for a design-system default. If something is genuinely impossible,
stop and ask Daniel rather than invent.

## 2. Type

- Font: **Inter**, bundled in the app (no web font request; the app works
  offline). Weights 400, 500, 600, 700, 800. Use the `@fontsource/inter` latin
  woff2 files or the official release; keep the OFL licence file next to them.
  Inter replaces Familjen Grotesk everywhere.
- Fallback stack: `Inter, 'SF Pro Display', system-ui, sans-serif`.
- Root letter-spacing `-.01em`. Headlines have their own tighter spacing in the
  source (`-.03em` to `-.04em`).
- Every number that changes live uses tabular figures
  (`font-variant-numeric: tabular-nums`), so nothing jitters as values update.

Type scale used in the source (px / weight):

| Use | Size | Weight | Tracking |
|---|---|---|---|
| Home title | 38 | 700 | -.04em |
| Live verdict ("Sounding good.") | 36 | 700 | -.035em |
| Feedback instruction | 36 | 800 | -.035em, line-height 1.05 |
| Fix instruction | 34 | 700 | -.035em, line-height 1.08 |
| Setup title | 32 | 700 | -.035em |
| Checking / result title | 30 | 700 | -.03em |
| Numbers big value | 44 | 700 | -.04em |
| Tile word | 19 (Main), 17 (LiveFix) | 600, 700 when off | |
| Body / sub | 15 | 400 | |
| Secondary | 14 | 400-600 | |
| Labels | 12-13 | 500 | |
| Tab bar labels | 10.5 | 600 | |

## 3. Themes and tokens

Four themes. **Graphite and bone is the default.** A fifth choice, "Follow the
phone", uses Graphite and bone when the phone is dark and Paper and ink when it
is light, and switches live when the phone switches.

| Theme key | Name in the app | Note shown in the picker |
|---|---|---|
| Bone | Graphite and bone | Default. Warm charcoal and soft cream, easy on the eyes in a dim hall. |
| Paper | Paper and ink | Cream and black ink, for bright halls and daytime. |
| Linen | Linen and olive | Off-white and deep olive. Calm and natural. |
| Mono | Studio mono | Black and white only, like pro studio gear. |

| token | Bone | Paper | Linen | Mono |
|---|---|---|---|---|
| base | `#151412` | `#f3eee4` | `#eee9dd` | `#0a0a0a` |
| text | `#f3f4f6` | `#1c1a17` | `#22251a` | `#f3f4f6` |
| dim | `#a6a9b2` | `#6b645a` | `#62664f` | `#a6a9b2` |
| faint | `#6e717a` | `#6b645a` | `#62664f` | `#6e717a` |
| acc | `#e8dcc4` | `#1c1a17` | `#5e6b3a` | `#f5f5f2` |
| accDeep | `#a8946c` | `#000000` | `#3b4523` | `#9a9a96` |
| accText | `#1a1712` | `#f3eee4` | `#f4f1e8` | `#0a0a0a` |
| blobA | `rgba(232,220,196,.10)` | `rgba(200,185,160,.35)` | `rgba(150,160,110,.22)` | `rgba(255,255,255,.06)` |
| blobB | `rgba(200,180,140,.06)` | `rgba(220,205,180,.30)` | `rgba(200,190,150,.25)` | `rgba(255,255,255,.03)` |
| g1 | `rgba(255,255,255,.075)` | `rgba(255,255,255,.55)` | `rgba(255,255,255,.55)` | `rgba(255,255,255,.075)` |
| g2 | `rgba(255,255,255,.045)` | `rgba(255,255,255,.40)` | `rgba(255,255,255,.40)` | `rgba(255,255,255,.045)` |
| gb | `rgba(255,255,255,.10)` | `rgba(40,30,20,.08)` | `rgba(40,30,20,.08)` | `rgba(255,255,255,.10)` |
| gh | `rgba(255,255,255,.10)` | `rgba(255,255,255,.6)` | `rgba(255,255,255,.6)` | `rgba(255,255,255,.10)` |
| gs | `rgba(0,0,0,.22)` | `rgba(60,40,20,.06)` | `rgba(60,40,20,.06)` | `rgba(0,0,0,.22)` |
| track | `rgba(255,255,255,.10)` | `rgba(40,30,20,.09)` | `rgba(40,30,20,.09)` | `rgba(255,255,255,.10)` |
| zone | `rgba(255,255,255,.22)` | `rgba(40,30,20,.18)` | `rgba(40,30,20,.18)` | `rgba(255,255,255,.22)` |
| accSoft | `#e8dcc433` | `#1c1a1722` | `#5e6b3a22` | `#f5f5f233` |
| hot | `#ffffff` | `#000000` | `#3b4523` | `#ffffff` |
| well | `rgba(0,0,0,.22)` | `rgba(40,30,20,.05)` | `rgba(40,30,20,.05)` | `rgba(0,0,0,.22)` |
| bar | `#151412d9` | `#f3eee4e6` | `#eee9dde6` | `#0a0a0ad9` |
| glow | `#e8dcc447` | `#1c1a1733` | `#5e6b3a33` | `#f5f5f247` |
| cap | `rgba(255,255,255,.06)` | `rgba(255,255,255,.6)` | `rgba(255,255,255,.6)` | `rgba(255,255,255,.06)` |

What each token is for:
- `base` page background. `text`, `dim`, `faint` text levels.
- `acc` the one accent. It marks the active tab, primary buttons, the meter
  dot, the orb, a word that needs attention, and nothing decorative.
  `accDeep` is its darker partner for gradients. `accText` is text on `acc`.
  `accSoft` is a tint of `acc` for pills and the feedback card.
- `blobA`, `blobB` the two slow background auras.
- `g1`, `g2`, `gb`, `gh`, `gs` glass: gradient top, bottom, border, top
  highlight, drop shadow.
- `track` meter and progress tracks, dividers. `zone` the target zone on a
  meter.
- `hot` the peak bar in the feedback ramp and spectrum, and the gauge dot.
- `well` inset panels ("Where" boxes). `cap` the fader cap housing.
- `bar` the solid backing of the Setup bottom action bar. `glow` the orb glow.

Attention rule (same in every theme): when a reading is off, its word turns
`acc` and goes from weight 600 to 700. Nothing else changes colour.

## 4. Glass, shape and depth

The glass is deliberately quiet. Exactly:

```css
.g {
  background: linear-gradient(180deg, var(--g1), var(--g2));
  backdrop-filter: blur(18px) saturate(120%);
  -webkit-backdrop-filter: blur(18px) saturate(120%);
  border: 1px solid var(--gb);
  box-shadow: inset 0 1px 0 var(--gh), 0 6px 18px var(--gs);
}
```

Radii: big cards 32, Home cards 28, Numbers spectrum 26, tiles and small cards
24, setup rows 22, numbers stat tiles 18, feedback waiting tiles 20, pills and
buttons fully round (999). Screen side margin 16. Tile grid gap 10.

## 5. Components

Build these once, in a small kit under `apps/web/src/ui/`, and use them on
every screen. Each takes tokens only.

- **Aura**: two radial blobs behind everything (source `aura()`): blob A
  460 px at left -120, top -140; blob B 420 px at right -160, top 220. Strong
  variant (feedback) scales both by 1.35 and moves B to top 120.
- **Header**: logo (30 px), title 15/600, sub 12 `dim`; right side a glass pill
  38 px tall showing the current service moment with a 7 px `acc` dot.
- **Orb**: 196 px on Main; 64 px fast on Feedback; 58 px still on the result
  card. Two ring outlines (1.5 px `acc`) that expand and fade, a breathing core
  with the radial gradient `acc` to `accDeep` plus a faint highlight, glow
  `0 0 34px var(--glow)`, and a check mark in `accText` on Main.
- **Tile**: label 12/500 `dim`, word, meter. Optional up or down arrow.
- **Meter**: 8 px track (`track`), target zone (`zone`, left 34 percent, width
  32 percent), a 14 px `acc` dot with a 3 px `base` ring. On LiveFix the dot
  also has `0 0 12px acc` glow.
- **Primary button**: `acc` fill, `accText` label, round, shadow
  `0 4px 12px rgba(0,0,0,.25)`. Heights 54 (fix), 58 (feedback), 66 (Start
  listening).
- **Glass button**: `.g`, `text` label.
- **Floating tab bar**: glass pill, left and right 16, bottom 22 above the safe
  area, 6 px padding, four items (Live, Setup, Learn, Reports) with the exact
  icon paths in the source. Active item: `accSoft` pill, `text` colour; others
  `dim`. Each item at least 44 px tall.
- **Chip** (Setup): 44 px round. Off: glass. On: `acc` fill, `accText` label,
  count badge 22 px (`accText` fill, `acc` number). Tap adds one; past 8 it
  goes back to 0.
- **Step dots** (Setup): three 28 x 5 round bars, current one `acc`.

## 6. Screens

The pictures show example words. In the app, every word and number comes from
the real engine, advisor and stores, never from fixtures, except in tests and
the design check page.

- **Live, sounding good** (`Main`): header, big orb, verdict, one sub line, 2 x 2
  tiles (How loud, The voice, The band, Low end), then one glass row with
  Feedback state and "Ears in the room" safe time.
- **Live, one fix** (`LiveFix`): the "Do this now" card replaces the orb: pill,
  instruction, reason, a "Where" well with the animated fader, the place on the
  desk and the move; "I did it" and "Show me where". Tapping "I did it" turns
  the card into "Checking" with a progress bar that fills over the real verify
  window, "Skip to the result", then the result card ("That helped." or the
  honest alternative from the engine). Tiles below update with the readings.
- **Live, feedback** (`LiveFeedback`): takes over the Live screen. Strong aura,
  the card filled with `accSoft` and an `acc` border at 33 percent, fast orb,
  the ringing frequency and trend, the five bar ramp with the last bar `hot`,
  the "Where" well, one 58 px "I did it". Other readings shrink into four
  waiting tiles at 45 percent opacity until the ringing stops.
- **Live, numbers on** (`LiveNumbers`): what "Show numbers" turns on. Gauge arc,
  big dB(A) value, stat row (LAeq 1m, LAeq 10m, dB(C), Loudness), room against
  target spectrum with the target band, feedback watch list. The "Numbers on"
  pill toggles back.
- **Home** (`Home`): settings button, greeting, room name, desk summary, the
  66 px "Start listening", the "Before next Sunday" card from the last report,
  then "Your setups".
- **Setup, what is on your stage** (`Setup`): back, step dots, title, running
  total, grouped chips that scroll under a fixed bottom bar ("Start over",
  "Next: your mixer") backed by `bar`.
- **Themes** (`Themes.png`): this is the look of the theme picker in Settings,
  under "Appearance": the four themes as live mini previews of the Live
  screen with their name and note, plus "Follow the phone" first. The choice
  applies immediately.

Screens without a picture (Soundcheck, Mixer, Calibrate, Learn, Report,
Recordings, Labelling, About, Settings) are restyled with the same kit, type
scale, spacing and tokens. Do not invent new components for them; if one truly
needs something new, make it in the kit, in the same style, and show Daniel a
screenshot in the PR.

## 7. Motion

Everything moves, nothing jumps. Animate only `transform` and `opacity` (and
colour during a theme change). Easing for anything that enters or responds:
`cubic-bezier(.2,.8,.2,1)`. Exact keyframes from the source:

```css
@keyframes blobA{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(30px,40px) scale(1.12)}}
@keyframes blobB{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(-40px,-30px) scale(1.08)}}
@keyframes breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.045)}}
@keyframes ring{0%{transform:scale(.9);opacity:.55}100%{transform:scale(1.35);opacity:0}}
@keyframes slide{0%,15%{transform:translateY(-28px)}60%,100%{transform:translateY(0)}}
@keyframes fill{from{width:0}to{width:100%}}
@keyframes rise{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}
```

| Thing | Motion |
|---|---|
| Aura blobs | blobA 14 s, blobB 17 s, ease-in-out, forever |
| Orb core | breathe 3.4 s ease-in-out forever; 1.1 s on feedback |
| Orb rings | ring 3.4 s ease-out forever, second ring delayed 1.7 s; 1.1 s on feedback |
| Fader hint | slide 2.4 s `cubic-bezier(.4,0,.2,1)` forever |
| Verify progress | fills over the real verify window, linear (do it with `transform: scaleX`, origin left) |
| A card appearing | rise .4 s |
| A card leaving | opacity to 0 and scale .98 over .18 s, then the next one rises |
| Meter dot | moves over .6 s to its new place (use `transform: translateX`, same end position as `left`) |
| Tile word change | old word fades out .12 s, new word rises in .24 s; colour and weight change with it |
| Press | any button or link scales to .96 over .15 s |
| Chip count | badge pops from scale .6 to 1 over .2 s; the total counts to its new value |
| Tab change | the active `accSoft` pill slides to the new tab over .32 s; the screen cross-fades with an 8 px rise over .24 s |
| Push screen (Home to Setup and the like) | slides in from the right by 28 percent and fades in over .32 s; back reverses it; Android back gesture and button do the same |
| Feedback takeover | the feedback card rises in, the aura grows to strong over .6 s, the other readings shrink to waiting tiles; a short haptic on arrival |
| I did it | a light haptic |

Live numbers on screen update no faster than 4 times a second and ease between
values, so they read calmly.

Reduced motion (the phone's setting): no aura drift, no rings, no breathing,
no fader slide; fades only, 150 ms or less; theme changes cross-fade.

## 8. Theme switching

It must feel like one surface changing colour, with no flash, no reflow and no
half-styled frame.

- Tokens are CSS custom properties on `:root[data-theme="..."]`. Register every
  colour token with `@property` (syntax `<color>`) so the browser can blend
  them.
- Switching uses the View Transitions API: `document.startViewTransition`
  with a circular reveal of the new theme growing from the tapped choice over
  .52 s, `cubic-bezier(.2,.8,.2,1)`. Where View Transitions are missing, the
  registered properties transition over .4 s instead. With reduced motion, a
  .15 s cross-fade.
- "Follow the phone" listens to `prefers-color-scheme` and switches with the
  same transition while the app is open.
- No flash at start: a tiny inline script in `index.html`, before any CSS
  paints, reads the saved choice (and the phone's scheme if following) and sets
  `data-theme` and the background colour.
- The Android status bar, navigation bar and `<meta name="theme-color">` follow
  the theme in the same frame (Capacitor StatusBar and the navigation bar
  colour), with light or dark icons to match.
- The choice is saved locally and survives restarts and updates.
- Switching never restarts audio, the engine or the current Live state.

## 9. Responsiveness

The design frame is 390 x 844. The app must look like the pictures there and
stay right everywhere else.

- Phones 320 to 480 wide: one column, 16 side margins, 2 x 2 tiles always.
  Headlines scale with `clamp()` so the 36 px verdict is 36 at 390 and never
  wraps badly at 320 (down to 28). The orb is 196 at 390, down to 160 on short
  or narrow screens.
- Heights: use `100dvh`. On short screens (under 720 px tall) the Live screen
  tightens its gaps first, then shrinks the orb; nothing hides under the tab
  bar; the content scrolls if it must.
- Safe areas: header pads by `env(safe-area-inset-top)`; the tab bar and the
  Setup bar sit 22 px above `env(safe-area-inset-bottom)`; scroll content pads
  so the last item clears the floating bar.
- Tablets and wide windows: the content is a centred column no wider than
  520 px; the aura stays full bleed. Landscape phones scroll; nothing overlaps.
- Text size: with the phone's font size at 130 percent nothing clips or
  overlaps; tiles grow taller instead.
- Touch targets at least 44 px. Text contrast at least 4.5:1 in every theme
  (check `dim` on glass in all four).

## 10. Performance

Section 11 of docs/plan.md still applies. On top of it:

- 60 fps for every animation and the theme switch on Daniel's Galaxy S21 FE,
  and no dropped frames that you can see on a low-end Android emulator profile.
- Blurred glass is costly: no more than the glass that the pictures show on a
  screen at once, and never blur inside a scrolling list on low-end devices
  (fall back to the solid `g1` colour there).
- Aura and orb animations pause when the app is in the background or the
  screen is hidden.
- A tap gets a visible response within 100 ms.

## 11. How it is checked

- **Visual tests**: Playwright renders each pictured screen with fixture data
  matching the picture's words, at 390 x 844, device scale factor 2, with
  animations paused at their start, in all four themes, and compares with the
  reference using pixelmatch (threshold .1). Mask the aura layer and the orb
  rings, which are mid-animation in the pictures. Pass: no more than 1.5
  percent of pixels differ per screen. These run in CI.
- **Design check page**: a hidden route, `#/design-check`, only in preview and
  debug builds, that shows each screen in each theme next to its reference
  picture, with a slider to wipe between them. Daniel uses this on his phone to
  confirm.
- **Theme switching test**: switching themes during a live session keeps the
  session running and changes every token.
- Screenshots of all screens in all four themes in each PR description.
