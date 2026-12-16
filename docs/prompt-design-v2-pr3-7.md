# Prompt: build design v2, PRs 3 to 7, in one continuous session

Paste everything below the line into your Claude Code session on teshlabs/eti. PRs 1
(foundations) and 2 (the kit) are merged on main.

---

Continue the design v2 build. Do PRs 3, 4, 5, 6 and 7 in this session, one after
another, without stopping to ask whether to continue. Open each PR, keep CI green on
it, write its description with screenshots, and move straight to the next one. Do not
wait for me to merge a PR before starting the next one's branch off main; branch the
next one off the previous one if it is not yet merged, and say so in its description.
Only stop and ask me a direct question when you are genuinely blocked: the spec and
the reference pictures disagree in a way you cannot resolve, a real product decision
is needed that the spec does not answer, or something in the existing app would break
in a way that is not yours to decide. Do not stop to tell me you are about to start
the next PR; just start it.

No compromises, anywhere in this work. That means, specifically:

- Every number in docs/design/v2/source/*.dc.html is ported exactly: every size,
  radius, gap, padding, weight, colour, opacity, duration and easing curve. Not
  rounded, not approximated, not replaced with a nearby value from a component
  library. If a value seems unusual, port it anyway; it is unusual on purpose.
- Every screen hits the 1.5 percent pixel-difference target against its reference
  picture, in all four themes, not just the Graphite and bone one. Do not lower the
  target, mask more of the picture than section 11 of docs/design-v2.md already
  allows, or call a screen done while it is over target. If after real effort a
  screen will not go under 1.5 percent, do not quietly leave it: say so in that PR's
  description, with the number, what you tried, and your best explanation, the way
  you already did for the Setup screen in PR 2.
- Every piece of motion in docs/design-v2.md section 7 is built as written: the exact
  keyframes, the exact durations, the exact easing. Nothing is skipped because it is
  fiddly, replaced with a generic transition, or left for "later polish." If the spec
  says something slides, it slides by that amount, over that time, with that curve.
- Every function and feature that exists today keeps working exactly as it does
  today, as the first prompt said. Re-read that rule before each PR: nothing in
  packages/dsp, packages/engine, packages/knowledge, packages/mixers, packages/ml,
  workers/brain, tools/replay or training/ changes, and no existing behaviour, data,
  setting or screen is dropped. All existing tests keep passing unchanged.
- Nothing is removed, hidden, or simplified away because the new layout is tighter
  than the old one. If a screen today shows more information or more controls than
  its reference picture does, ask me where it goes rather than leaving it out.
- Do not use a generic icon, spinner, loading skeleton, empty state, or error message
  from a library default. Build every one of them in the kit's own look: the glass,
  the tokens, the type, the motion. A screen with no reference picture still gets this
  level of care, not a plainer version of it.
- Full responsiveness and accessibility on every screen you touch, per
  docs/design-v2.md sections 9 and 10, not only on the ones with reference pictures.
  Every touch target at least 44 px, every text colour at least 4.5:1 against what is
  behind it, in all four themes, checked, not assumed.

Read docs/design-v2.md in full again before starting, along with
docs/design/v2/source/*.dc.html and the reference pictures, even though you read them
for PRs 1 and 2. Re-check the kit from PR 2 against the spec as you use it; if you find
a gap or a mistake in the kit while building these screens, fix the kit in the PR that
found it and say so, rather than working around it.

## PR 3: navigation and the shell

- The floating tab bar from the kit, wired to real navigation between Live, Setup,
  Learn and Reports, with the active tab's pill sliding to its new position over
  .32 s and the screen cross-fading with an 8 px rise over .24 s, exactly as spec
  section 7 says.
- Push and back transitions for every screen that navigates to another: slide in
  from the right by 28 percent while fading in over .32 s; back reverses it exactly.
  Android's back gesture and back button both trigger this, not just an in-app back
  button.
- Safe-area handling for the tab bar and every pushed screen, per section 9.
- The centred 520 px column on wide screens and tablets, with the aura full bleed
  behind it, applied at the shell level so every screen gets it free.
- Reduced-motion fallback for every transition in this PR: plain fades, no slide, no
  pill movement animation (it still ends in the right place).
- Tests: the tab bar's active state, the back-gesture and back-button behaviour, and
  a reduced-motion snapshot.

## PR 4: Live, all four states, fully wired

This is the screen volunteers watch all service. Build all four states from the kit,
each wired to the real engine, store and verify logic already in the app; no fixture
data outside of tests and the design check page.

- **Sounding good** (Main): header, orb at 196 px breathing and ringed as spec
  section 5 describes, verdict text, one sub line, the 2x2 tile grid (How loud, The
  voice, The band, Low end) reading real metrics, and the feedback-and-safe-time glass
  row underneath.
- **One fix** (LiveFix): the full card with pill, instruction, reason, the "Where"
  well with the sliding fader-hint animation, "I did it" and "Show me where". Wire
  "I did it" to the real verify flow: the card turns into "Checking" with a progress
  bar that fills over the actual verify window from the engine (use `transform:
  scaleX`, linear, exactly matching the window's real duration, not a fixed guess),
  "Skip to the result" ends it early, and the result card shows the engine's real
  verdict (Helped, No change, or Worse with its undo move), never a placeholder word.
- **Feedback** (LiveFeedback): the takeover exactly as section 5 and 6 describe: the
  aura growing to its strong variant over .6 s, the card filling with `accSoft` and
  an `acc` border at 33 percent, the fast orb, the real ringing frequency and trend
  from the engine, the five-bar ramp with the last bar `hot`, the "Where" well, the
  58 px "I did it", and the other readings shrinking into four waiting tiles at 45
  percent opacity until the ringing genuinely stops, not on a timer.
- **Numbers on** (LiveNumbers): the gauge arc, big dB(A) value, the stat row, the
  room-against-target spectrum with the target band, and the feedback watch list, all
  from real metrics, updating no faster than 4 times a second and easing between
  values as section 7 requires. The "Numbers on" pill toggles the real setting.
- Haptics: a short haptic when the feedback card arrives, and a light haptic on every
  "I did it" tap. Use Capacitor's Haptics plugin; if it is not already a dependency,
  add it.
- The tile word-change motion (old word fades out .12 s, new word rises in .24 s,
  colour and weight change with it) on every tile, every time a reading changes.
- Meter dots moving over .6 s on every meter, every time.
- Tests: each of the four states rendered with real engine fixtures that match the
  reference pictures' numbers, the verify-window progress bar timing against a mocked
  engine window, and the feedback-takeover trigger and release conditions.

## PR 5: Home and Setup

- **Home**: settings button (this is where the gear button and a proper Settings
  screen first appear; move the Appearance section from About into Settings here,
  keep a link from About to Settings for anyone who looks there out of habit),
  greeting, room name, desk summary, the 66 px "Start listening" button, the "Before
  next Sunday" card reading the real last report, and "Your setups" reading the real
  saved setups. The "Pick up where you left off" resume card that already exists
  keeps working, restyled with the kit.
- **Setup**: back, step dots, title, running total, the grouped chips scrolling under
  the fixed bottom bar ("Start over", "Next: your mixer"), wired to the real stage
  and mixer data exactly as today, with nothing dropped. Fix the two sub-pixel issues
  Claude Code already found in PR 2 (the chip-grid half-pixel offsets and the bottom
  bar's 1 px height difference) so this screen actually clears 1.5 percent in every
  theme this time, not just close to it.
- Chip tap behaviour exactly as section 5: adding one, the count badge popping from
  scale .6 to 1 over .2 s, past 8 it returns to 0, and the total counting up with the
  CountUp primitive from the kit.
- Tests: Home's resume-card logic, Setup's chip counting and the step-dot progression,
  all against real stored data, not fixtures.

## PR 6: every other screen

Soundcheck, Mixer, Calibrate, Learn, Report, Recordings, Labelling, About and the new
Settings screen (if not already finished in PR 5), restyled with the kit, the type
scale, the spacing rules and the tokens, to the same standard as the pictured screens,
with the same care on glass, motion, loading states and error states. Nothing on any
of these screens is removed, renamed without reason, or made less capable than it is
today; this is a restyle, not a redesign of their function. Screenshot each one in all
four themes in the PR description, since none has a reference picture, so I can review
them properly.

## PR 7: proof

- The Playwright visual tests against every reference picture in CI, exactly as spec
  section 11 describes: animations paused at their start, aura and orb rings masked,
  pixelmatch threshold 0.1, at most 1.5 percent of pixels different per screen, run in
  CI on every push.
- The hidden `#/design-check` route, in preview and debug builds only, showing each
  pictured screen next to its reference picture with a wipe slider.
- The responsiveness checks at every size section 9 names: 320x640, 360x780,
  390x844, 430x932, a landscape phone, a 768-wide tablet, and 130 percent font size,
  automated where Playwright can do it and documented with screenshots where it needs
  a person to judge.
- Contrast checks for every text colour on every surface it sits on, in all four
  themes, automated (compute the actual contrast ratio in the test, do not eyeball
  it), failing the build if anything is under 4.5:1.
- A frame-time check, on a throttled CPU profile approximating the S21 FE, that the
  theme switch, the feedback takeover, and the tab change hold 60 fps, or as close to
  it as Playwright and CI hardware can actually measure; say plainly in the PR what
  this check can and cannot prove on CI hardware versus a real phone.
- Run every one of these against every PR's work, not just new code written in PR 7;
  if PRs 3 to 6 left anything short of the targets in docs/design-v2.md, this is where
  it gets caught and fixed, not where it gets reported and left.

## Every PR, same as before

- Plain description of what changed and why, screenshots of the changed screens in
  all four themes at 390x844 beside their reference pictures where one exists.
- The Cloudflare preview link in the description and in your reply to me.
- TypeScript strict, no emojis, no secrets, why-comments, commits authored as Daniel
  Omotesho <250134637+danielomoteshohacks@users.noreply.github.com>.
- You do not merge. I merge after I look at each preview.

When PR 7 is open, reply with one line per PR (3 through 7), its preview link, the
final pixel-difference number for every screen in every theme, and anything in this
whole set of work that is not fully to spec, with the reason, so I can decide on each
one myself rather than finding out later.
