# Build prompt: Etí as a real Android app

Give this whole prompt to Claude Code as one continuous session. Read CLAUDE.md,
docs/plan.md, docs/v1.md and docs/design-v2.md first. Work through every part
below in order without stopping to ask permission between parts. Follow the
repo's small-PR rule: one idea per PR, each with a plain description, each
merged only when Daniel says so. Report back at the end with every PR link, the
proof each part asks for, and anything you could not finish, stated plainly.

## What "done" means

Daniel opens Etí on his Galaxy S21 FE and it feels like an app made by a
serious audio company (think Dolby, Sonos, DTS:X, Teenage Engineering), not a
website in a frame. Every merge to main reaches his phone by itself, with as
little data as the change needs. He can sign in, and his venues and setups
follow his account. The back button always does what Android users expect.
If, at the end, the app looks and moves the way it does today, this prompt
has not been done.

Two hard rules hold throughout:
- Audio never leaves the device. Accounts sync settings, never sound.
- Every function that works today keeps working. Nothing is removed. Existing
  tests keep passing; where a test pinned old layout on purpose, replace it
  with one that pins the new layout, and say so in the PR.

## Part A: the update loop, finished properly

PR #52 removed the R2 binding that broke every production deploy since the
self-update merge. Start from there.

1. **Prove the loop works end to end.** After #52 is merged and deployed,
   `https://eti.teshlabs.workers.dev/updates/manifest.json` must return real
   JSON, not index.html. Then make a visible one-word change, merge it, and
   confirm (through About's version line) that a phone on the previous bundle
   picks it up on the next open. Write down how you confirmed it.
2. **Stop the service worker inside the app.** apps/web/src/main.ts registers
   /sw.js unconditionally in production, and sw.js serves "/" from cache. In
   the native shell that can keep serving the old index.html after the updater
   switches bundles, so updates would seem not to apply. Register it only on
   the web (`!Capacitor.isNativePlatform()`), unregister any existing one in
   the native shell, and add a test.
3. **Only download what changed.** Each update bundle is about 18 MB today,
   because it carries the 15 MB recognition model and the 15 MB ONNX runtime
   that almost never change. Daniel pays for mobile data; a one-line text fix
   must not cost 18 MB. Use the updater's per-file (manifest/delta) download,
   so files whose hash matches one the phone already has are reused, not
   fetched. Verify the exact API against the @capgo/capacitor-updater version
   in package.json before building on it. If that is not possible
   self-hosted, keep the model and runtime out of the OTA bundle and load them
   from the copy built into the APK. Either way: show, with numbers, what a
   text-only change costs to download before and after.
4. **One fixed debug signing key.** CI signs debug APKs with a fresh,
   throwaway key on each runner, so a newer APK cannot install over an older
   one, and Google Sign-In (Part D) needs a stable certificate fingerprint.
   Generate one debug keystore, keep it as a GitHub Actions secret (base64),
   never in the repo, and sign every debug build with it. Document it in
   docs/android-signing.md.
5. **Batch native changes so Daniel reinstalls at most once.** List every
   native change Parts B and D need (new Capacitor plugins, manifest entries,
   the signing key) and land them together in one native PR, then bump
   `MIN_NATIVE_VERSION` once. After that single reinstall, everything else in
   this prompt must arrive by self-update. Tell Daniel clearly when that one
   reinstall is due.
6. **Make updates visible.** About shows the running bundle version, the
   native version, when it last checked, and the result in plain words ("Up to
   date", "Update ready, opens next time", "Needs a new install").

## Part B: the native shell

These are the specific reasons the app feels like a web page today. Fix every
one, each with a pass/fail line in its PR.

1. **Back button.** App.svelte's backButton handler calls
   `CapacitorApp.exitApp()` whenever the current screen has nothing of its own
   to undo, so back from the top of Setup, Learn or Reports kills the app, and
   a running listening session with it. Replace it with a real navigation
   stack. Back closes, in order: an open sheet or dialog, a pushed screen,
   then a non-Live tab (returning to the first tab). Only on the first tab's
   root does back leave, and it minimises (`CapacitorApp.minimizeApp()`, the
   Android convention), never exits, so listening continues in the
   foreground service. Support Android's predictive back gesture. Unit-test
   every case.
2. **Real navigation and motion.** Today only the theme switch has a
   transition. Build one motion system and use it everywhere: pushed screens
   slide in and out with a parallax underlay, tabs cross-fade, sheets rise with
   a spring and can be dragged down to dismiss, lists stagger in once on first
   load (not on every return). Use spring physics, not fixed-duration CSS
   easing, and interrupt cleanly when a gesture reverses. Everything runs on
   the compositor (transform and opacity only) at 60 fps on the S21 FE. Respect
   the system's reduce-motion setting.
3. **Stop behaving like a browser.** Globally: no tap highlight, no text
   selection or long-press callout on UI (real inputs and genuinely copyable
   text excepted), `overscroll-behavior: none` on the app root with in-app
   scroll areas that feel native, `touch-action` set so no double-tap zoom and
   no pinch zoom, no visible web scrollbars, no image dragging. Viewport meta
   gains `viewport-fit=cover` and `user-scalable=no`, and safe-area insets are
   applied on every screen, top and bottom.
4. **Press states and haptics.** Every tappable thing gets an immediate press
   state (scale and tone, under 16 ms) so the app never feels like it ignored
   a tap. Haptics are used only in Live.svelte today. Wire them across the
   app with a small shared helper: selection tick on tab, chip and setup
   changes; light impact on toggles and primary buttons; success and warning
   notifications where the engine confirms or rejects a fix. Never on scroll.
5. **Launch and edges.** A native splash that hands off to the first painted
   screen with no white or unstyled flash. Status bar and navigation bar
   themed on every screen in all four themes, edge to edge. Keyboard opening
   never jumps or covers the field being typed into.
6. **Speed is part of the feel.** Cold start to an interactive Home under
   1.5 s on the S21 FE, tab switches under 100 ms, no layout shift after first
   paint. Add these to the budgets in docs/plan.md section 11 as tests.

## Part C: rebuild the screens to app standard

Keep Etí's identity: the four themes and their tokens, Inter, the ear logo,
plain words. Change the rest where it makes the app better. Daniel has said
the current look reads as gradients and gloss on a web page. Move towards
how the best audio apps feel: confident type and spacing, fewer effects doing
more, information that is obvious at a glance in a dark church from arm's
length.

For every screen (Home, Live with all four states, Setup and its flow,
Soundcheck, Calibrate, Mixer, Learn and its catalogue, Teach, Mark,
Labelling, Recordings, Reports list and Report, Appearance, About):
- Use native-style patterns: large titles that collapse on scroll, grouped
  settings lists, bottom sheets for choices instead of inline link rows (Home's
  Change / Add / Rename / Copy / Delete row becomes a proper setup switcher
  sheet), swipe actions where a list item has them, empty, loading and error
  states designed rather than defaulted.
- Glass and gradients only where they carry meaning (Live's status), not as
  wallpaper.
- Before writing code for this part, produce one design proposal covering
  every screen in all four themes, rendered as pictures, and show it to Daniel
  through a PR. Build only after he approves. Then capture new reference
  pictures and point design-check at them, replacing the v2 references
  deliberately, not loosening thresholds.

## Part D: accounts, profiles and venues

Build it, in this order, one PR each:

1. **Architecture doc**, docs/accounts-and-venues.md: what syncs (the local
   setups that already exist: venue name, mixer profile, inputs, calibration,
   balance targets, preferences), what never syncs (audio, recordings), data
   model, sign-in flow, offline behaviour, conflict rule (same setup changed on
   two phones offline), deleting an account and its data. Backend on the free
   tier of something that needs no card: check Cloudflare D1 and Workers KV
   against Cloudflare's current documentation before choosing; if either needs
   billing, say so and pick another free option. Do not repeat the R2 mistake.
2. **Sign-in**: Google first, with a native sign-in sheet (Android Credential
   Manager through a maintained Capacitor plugin), not a web redirect. "Use
   without an account" stays fully supported: everything works offline and
   signed out, exactly as now.
3. **Sync**: setups and preferences follow the account. First sign-in offers
   to move the phone's existing setups into the account; nothing is lost.
4. **Profile**: a profile screen with name, signed-in account, venues, sign
   out, and delete account.

Any Google Cloud or Cloudflare setup only Daniel can do: write it as short
numbered steps he can follow on his phone, and do it as late as possible so it
blocks nothing else.

## Part E: is the engine right?

Daniel asked whether the maths and the architecture are actually correct. Do
not change packages/dsp, packages/engine or packages/knowledge for style.
Write docs/engine-audit.md: for each DSP function and each engine decision,
what it claims, how it is tested, whether the tests use known answers, and
where you think it is wrong or untested. Where you find a real bug, write the
failing test first, then the fix, in its own PR. Mark anything that needs
Daniel's ears to judge as a question for him, not a guess.
