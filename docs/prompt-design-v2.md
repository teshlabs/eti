# Prompt: build design v2

Paste everything below the line into a new Claude Code session on teshlabs/eti.

---

Daniel has approved a full redesign of the Etí app. It is the current work: build it
now.

Only the front end changes. This is a user interface redesign and nothing else:
- Every function and every feature stays exactly as it works today. Same behaviour,
  same results, same flows, same settings, same data, same timing.
- Do not touch packages/dsp, packages/engine, packages/knowledge, packages/mixers,
  packages/ml, workers/brain, tools/replay or training/. Do not change the audio
  capture, the workers and worklets, the stores, the database, the reports or any
  logic in apps/web/src/lib, beyond the smallest glue a new screen needs to read the
  same data. If a screen seems to need new logic, stop and ask Daniel.
- Nothing is removed. Every screen, button, option and piece of information the app
  has today is still there after the redesign, in the new look. If the design has no
  place for something that exists today, ask Daniel where it goes; do not drop it.
- What the app says stays the same, except where a word in the design differs from
  today's wording.
- All existing tests must still pass unchanged. If one fails, the redesign broke
  something: fix the redesign, not the test.

Read these first, completely, before writing any code:
- CLAUDE.md
- docs/design-v2.md, the spec. It is the source of truth for this work.
- docs/design/v2/source/*.dc.html, the exact markup and inline styles of each screen.
- docs/design/v2/tokens.json, the four themes.
- Every picture in docs/design/v2/reference/, all four themes, and Themes.png. Open
  each one and look at it.
- The current apps/web/src (App.svelte, the screen components, app.css, lib/settings.ts,
  lib/live.ts) so you know where each piece of real data comes from.

What "exact" means here:
- The app must match the reference pictures at 390 x 844, scale 2, in all four themes.
  Same layout, spacing, sizes, radii, weights, colours, words, icons and order. Port
  the numbers from the source markup as they are. Do not round them, restyle them,
  swap in library defaults, add shadows or gradients that are not there, or "improve"
  anything. If you think something should be different, ask Daniel in the PR; do not
  change it on your own.
- Colours only through the theme tokens. No colour literal in a component.
- Every word and number on screen comes from the real app state. The pictures' words
  are examples; use fixtures only in tests and on the design check page.
- Where the spec and the pictures seem to disagree, the pictures win; say so in the PR.
- If something cannot be done exactly, stop and ask Daniel. Do not invent.

Build it in these pull requests, one idea each, in this order. Each one must leave
main releasable, with CI green, before the next starts.

1. Foundations: Inter bundled locally (400 to 800, latin woff2, with its OFL file),
   Familjen Grotesk removed; the tokens as CSS custom properties per theme, each colour
   registered with @property; the theme store (Graphite and bone default, Paper and
   ink, Linen and olive, Studio mono, Follow the phone) saved locally; the no-flash
   inline script in index.html; Android status bar, navigation bar and theme-color
   following the theme; theme switching exactly as spec section 8 (View Transitions
   circular reveal from the tap, 0.52 s; property transition fallback; reduced-motion
   cross-fade); the Appearance section in Settings that looks like Themes.png.
   Switching must never restart audio or reset the Live state. Tests for the store,
   the follow-the-phone switch and the no-flash script.
2. The kit in apps/web/src/ui/: Aura, Header, Orb, Tile, Meter, PrimaryButton,
   GlassButton, TabBar, Chip, StepDots, the glass class and the motion primitives
   (rise, leave, press, word change, count up). Every keyframe and timing from spec
   section 7, exactly. Reduced motion handled in one place. Animations pause when the
   app is hidden.
3. Navigation and shell: the floating tab bar with the sliding active pill, tab
   cross-fade, push and back transitions, Android back, safe areas, the centred 520 px
   column on wide screens.
4. Live: all four states (sounding good, one fix with checking and result, feedback
   takeover, numbers on) wired to the real engine output, verify window and moments.
   Haptics on feedback arrival and on "I did it". Meter dots and numbers ease, numbers
   update at most 4 times a second.
5. Home and Setup, wired to the real stores.
6. Every other screen (Soundcheck, Mixer, Calibrate, Learn, Report, Recordings,
   Labelling, About, Settings) restyled with the kit and tokens only. Screenshot each in
   all four themes in the PR so Daniel can review them, since they have no reference
   picture.
7. Proof: the Playwright visual tests against the reference pictures in CI (spec
   section 11: animations paused, aura and orb rings masked, pixelmatch threshold 0.1,
   at most 1.5 percent of pixels different per screen); the hidden #/design-check page
   in preview and debug builds with a wipe slider between the app and each reference;
   responsiveness checks at 320 x 640, 360 x 780, 390 x 844, 430 x 932, a landscape
   phone, a 768 wide tablet and 130 percent font size; contrast checks for every text
   colour on every surface it sits on, in all four themes; a frame-time check that the
   theme switch, the feedback takeover and the tab change hold 60 fps.

For every PR:
- Plain description of what changed and why, with screenshots of the changed screens
  in all four themes at 390 x 844, side by side with the reference pictures where one
  exists.
- The Cloudflare preview link written directly in the PR description and in your reply
  to Daniel.
- Follow CLAUDE.md: TypeScript strict, no emojis anywhere, no secrets, why-comments
  only, commits authored as Daniel Omotesho
  <250134637+danielomoteshohacks@users.noreply.github.com>.
- Do not merge. Daniel merges after he has looked at the preview on his phone.

Anything you notice that belongs to later work (the "That's wrong" button, the replay
lab, speech cues for service moments, two-mic capture, external mics) goes in
docs/later.md, not into these PRs.

When all seven are done, reply with one line per PR, its preview link, and anything
you could not match exactly and why.
