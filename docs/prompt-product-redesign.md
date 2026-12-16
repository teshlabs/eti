# Build prompt: Etí, the product

Give this whole prompt to Claude Code as one continuous session. It replaces the
unbuilt parts of docs/prompt-native-polish-accounts.md (Part C and Parts D2 to
D4). Read CLAUDE.md, docs/plan.md, docs/v1.md, docs/accounts-and-venues.md,
docs/design-v2.md and docs/design/v3/README.md first.

Work like a product team that has been handed the whole front end: a design
lead, two front-end engineers and a QA engineer. Make the design decisions
yourselves, write down why, build them, test them and ship them. Do not stop
to ask permission between steps. Commit one idea per commit, open the pull
request as soon as the first commit is pushed, keep pushing to it, and give
Daniel the Cloudflare preview link in the pull request. Report back at the end
with what was built, the proof, and anything not finished, said plainly.

**This round ships to the web only.** Build and verify everything in the
browser at the Cloudflare preview and on production after merge. Do not
change anything under apps/android in this round. The Android build is the
next conversation.

## 1. The brief

Etí is used by church sound volunteers, most of them not trained engineers,
often nervous, often in a dark room, on a Sunday morning, with the service
about to start. The app listens from where the congregation sits and tells
them, in plain words, what to change on the mixer, then checks it worked.

Daniel's three tests for every screen, in this order:

1. **Easy to understand.** Someone who has never mixed knows what the screen
   is telling them and what to do next, at a glance, from arm's length. No
   unexplained numbers on the main path. Numbers exist for those who ask.
2. **Good to look at.** It should feel like a serious audio company made it.
   References for the feel, not for copying: Dolby's apps, DTS Sound
   Unbound, Sonos, Teenage Engineering, Ableton Note. What they share:
   confident type, a restrained palette, real precision in spacing and
   alignment, effects only where they mean something, instruments that look
   like instruments.
3. **Works every time.** Nothing breaks, nothing flickers, no animation ever
   stutters or gets stuck half-way, no screen ever shows a blank or a raw
   error. Section 6 says how that is proven.

What it must not be:
- **Not a streaming or media app.** No album-art tiles, no carousels, no
  "for you", no now-playing bars, no content feeds. Nothing that suggests
  music playback. Etí is a measuring and advising instrument.
- **Not generic AI-made UI.** No purple or multicolour gradients, no
  glassmorphism as wallpaper, no cards nested in cards, no decorative
  blobs, no emoji, no stock icon sets used as decoration, no cheerful
  "Welcome back!" copy with a waving hand, no filler illustrations.
- **Not a spreadsheet.** Data the volunteer needs is shown as a judgement
  ("Voice is buried") with a clear action, not as a table of decibels.

## 1a. What Etí does, so the design serves it

Every design decision starts from this. It is a summary of what the app
already does; none of it is to be rebuilt.

- **It listens like the congregation hears.** The phone sits where people
  sit. What its microphone hears is never the clean mix: it is the speakers
  plus everything the room does to them (reflections, build-ups, echo,
  ringing). Every judgement Etí makes is about that real sound in that real
  room, not about a multitrack in headphones. The design must make this
  clear without a lecture: "This is what the room hears", not "Channel 3 is
  at -12 dB".
- **It knows what is playing.** The recogniser follows 13 sound groups
  (packages/ml/src/interim.ts: speech, singing, choir, keys, piano, organ,
  kit, percussion, bass, guitar, violin, horns, talking drum) and the
  moment in the service (worship, preaching, quiet and so on). Show the
  volunteer, at a glance and live, what Etí hears playing right now, and
  read the instruments from @eti/ml instead of hard-coding a list: a
  parallel session (docs/prompt-instrument-recognition.md, coordinated by
  docs/prompt-master.md) is growing it into a church instrument hierarchy
  of families, instruments and parts (drums, kit, hi-hat), each reported
  at the depth its confidence supports. Design for dozens of instruments
  and for a line that reads "Drums" one moment and "Hi-hat" the next. When
  the recogniser is unsure, the design says so honestly instead of
  pretending; certainty is never invented by the interface.
- **It works in real time.** The screen keeps up with the room. Live state
  changes are smooth, never jumpy, never late, and never cause a layout to
  shift under the volunteer's finger.
- **It prevents problems before they hurt.** Feedback, ringing, harshness,
  a buried voice, boom. Danger (feedback about to happen or happening) must
  be unmistakable and must win over everything else on screen, instantly.
- **It gives one clear decision at a time.** Where on the mixer, what to
  move, how much, in the volunteer's words ("Channel 1, main voice: the
  fader, down two finger-widths").
- **It checks the fix worked.** After "I did it", Etí listens again and
  says whether it helped. Design this loop as the heart of the product:
  ask, act, check, and a clear sense of progress when things get better.
- **It assists; it never takes over.** The volunteer is in charge. Nothing
  in the design suggests Etí is controlling the mixer. Every suggestion can
  be declined or marked "that's wrong".
- **It serves the whole range of users.** A first-time volunteer sees calm
  plain words. An experienced engineer can open the detail (levels, bands,
  what was heard, why the advice was given) without it ever cluttering the
  main path. Design two depths: the plain answer, and the evidence behind
  it, one tap away.
- **Where it is used:** churches first, then event halls and studios.
  Concerts and large stages are not supported yet; do not design for them
  or imply them.

## 2. What does not change

Functionality stays exactly as it is. The redesign changes how things look,
move and are organised, never what Etí hears, decides or advises.

- Do not touch packages/dsp, packages/engine, packages/knowledge,
  packages/mixers, packages/ml, workers/brain, tools/replay or training/.
- In apps/web, the listening pipeline is also off limits: capture.ts,
  eti-capture.ts, native-capture.ts, native-pcm.ts, recognition.ts,
  moments.ts, balance-advice.ts, calibration.ts, room-store.ts,
  room-worker-client.ts, recorder.ts, recordings.ts, memory-recorder.ts and
  format-recording.ts in src/lib, and the workers and worklets in src
  (dsp-worklet, ml-worker, ml-tap-worklet, native-dsp-worker,
  recorder-worklet, room-worker). Screens read from them; screens never
  change how they hear, recognise, judge or advise. If a screen needs data
  in a different shape, adapt it in the screen's own code.
- Before designing anything, write docs/design/v4/inventory.md: every screen,
  state, control, message, setting and flow in apps/web today, each with
  where it lives in the new design. Nothing may be dropped. Anything moved
  is listed with its old and new place. Review this list again at the end
  and tick every line.
- Every existing test keeps passing. Tests that pin the old layout on
  purpose (visual references, DOM structure) are replaced by tests that pin
  the new one, and each replacement is named in the pull request.

## 3. Design decisions to make, and record

Write docs/design-v3.md, replacing docs/design-v2.md as the source of truth,
and update the design line in CLAUDE.md to point at it. It must cover, with
the reason for each choice:

- **Type:** families, a scale with no more than six sizes, weights, and when
  each is used. Numbers that change live use tabular figures.
- **Colour, from scratch:** replace the four old themes (Graphite and
  bone, Paper and ink, Linen and olive, Studio mono) with **two new
  themes: one dark, one light**, designed fresh, not repainted from the
  old palettes. Dark is the default, because Etí is mostly used in dim
  churches; light must be just as finished for daytime and bright rooms.
  Offer three choices in Profile: Dark, Light, and Match the phone.
  Each theme has one accent that means "act on this" and nothing else,
  plus clear good, warning and danger colours that never rely on colour
  alone. 4.5:1 contrast for all text, 3:1 for controls. Anyone who had
  chosen an old theme moves to the nearest new one (the dark old themes
  to Dark, the light ones to Light) without losing their place; test it.
- **Space and layout:** an 8 px grid, consistent margins, safe-area aware,
  320 to 430 px wide phones first, tablet and desktop handled properly
  (centred column with a sensible maximum width, not stretched).
- **Components:** one library in apps/web/src/ui, each documented with its
  states (rest, pressed, focused, disabled, loading, error). At least:
  buttons, list rows, section headers, toggles, steppers, chips, text
  fields, sheets, dialogs, toasts, tab bar, top bar, empty, loading and
  error states, the level meter and the room strip.
- **Motion:** one spring-based system (build on what B2 already added).
  Name every motion and its purpose. Interruptible, transform and opacity
  only, reduced-motion respected.
- **The instrument:** how Etí shows that it is listening (one living
  indicator, calm, never distracting), how it shows a judgement, how it
  shows "do this now", and how it shows that a fix worked.
- **Brand:** the ear mark used with intent (launch, sign-in, Home, the
  listening indicator), not stamped everywhere.
- **Words:** a short voice guide. Plain, calm, short sentences, the
  volunteer's words not an engineer's.

**Start fresh, and research first.** This is a new visual identity, not a
restyle of the old one. Do not reuse the old palettes, glass, aura blobs,
orb or card treatments because they exist. Before deciding anything, study
how the best audio products present themselves (Dolby's apps, DTS Sound
Unbound, Sonos, Teenage Engineering, Ableton Note, and the hardware
displays of serious audio gear): their colour, type, density, motion, how
they show levels and state, and what makes them feel like instruments
rather than websites. Write the findings as principles in
docs/design-v3.md, and copy no brand's assets, logos or exact styling.
Then make every decision against Daniel's three tests in section 1, in
order. If docs/design-v3.md already exists from an earlier session, rewrite
it on these terms rather than extending it.

docs/design/v3/ (the earlier proposal) is a reference only, not a
constraint. Daniel found it clean but plain and too much like a phone's
settings app. Keep its good decisions (the "Do this now" card, room strips,
docked tab bar, grouped lists, sheets) and give the product its character.

## 4. Accounts, venues and setups

### The model

```
Account
  Venue          a physical place: name, kind (church, event hall, studio),
                 what it calls the main speakers, the room measurement,
                 the phone calibration
    Setup        a way that place is used: name (e.g. "Sunday service",
                 "Youth night"), the inputs, the mixer, the balance taught
                 in line check
```

An account can have many venues; a venue can have many setups. Room and
calibration belong to the venue because they describe the physical place;
inputs, mixer and balance belong to the setup. Today apps/web/src/lib/setups.ts
keeps all of this on one Setup record in IndexedDB. Migrate it: each existing
setup becomes one venue holding one setup, with every field preserved. Write
the migration test first, with real-shaped fixtures, including a setup that
was never configured and one with every field filled.

### Storage now, database later

Daniel will choose the database later. So build every account, venue and
setup operation behind interfaces (for example AuthProvider and
AccountStore) with one implementation now that works fully in the browser:

- **Accounts on this device:** stored in IndexedDB. Email accounts have
  their passwords hashed with PBKDF2 through WebCrypto (a random salt per
  account, at least 210,000 iterations), never stored or logged in plain
  text.
- **Google sign-in:** real Google Identity Services on the web, using a
  client ID read from build config (`VITE_GOOGLE_CLIENT_ID`), never
  hard-coded. Verify the ID token's audience and expiry on the client for
  now and mark clearly in code that server verification arrives with the
  database. Until the client ID exists, the Google button shows a calm
  "Google sign-in is being set up" note and the other paths keep working.
  Write docs/google-sign-in.md: the exact steps for Daniel to create the
  OAuth client ID in Google Cloud Console on his phone (free, no card),
  which origins to add (production and the preview pattern), and where to
  put the ID.
- Swapping in the real database later must mean writing one new
  implementation of each interface, with no screen changes. Prove that with
  a second, in-memory implementation used by the tests.

### The flows

Decide the details, but these must exist and work:

- **First open:** a short welcome (the ear mark, one sentence on what Etí
  does), then sign in. Google is the main button. Email sign-in and
  create-an-account sit below it. "Continue without an account" is
  available but quiet: a volunteer on a Sunday morning must never be blocked
  by a login screen, and the app must work fully offline.
- **Create account with email:** name, email, password with a visible
  strength hint, show or hide password, inline validation that explains
  itself, no surprise errors after submit.
- **Sign in, sign out, forgot password.** Forgot password says honestly
  that resetting by email arrives with the database, and offers what is
  possible now.
- **After sign-in, first time:** name your first venue, choose its kind,
  then go straight into the existing Setup flow for its first setup. If the
  device already has setups from before, offer to bring them into the
  account; nothing is lost either way.
- **Returning:** open straight to Home for the last venue and setup used.
  No welcome, no login, unless signed out.
- **Switching:** one clear switcher for venue and setup, reachable from
  Home and Live, with add, rename, duplicate and delete. Delete always
  confirms and says what will be lost.
- **Profile:** name, how they signed in, their venues, appearance (Dark,
  Light or Match the phone), about, sign out, delete account (confirmed, and it really
  deletes everything stored for that account on this device).
- **Guest to account:** someone who continued without an account can create
  one later and keep everything.

## 5. Every screen

Redesign and rebuild every screen and state, not only the ones that were
pictured before: welcome, sign-in, create account, forgot password, first
venue, Home, the venue and setup switcher, Live (idle, listening with
nothing to judge, a fix, feedback emergency, all good, numbers), Setup and
all its steps, Soundcheck and its result, Calibrate, Mixer, Learn and its
catalogue and topics, Teach, Mark, Labelling, Recordings, Reports list,
a Report, Profile, Appearance, About, and every empty, loading, error,
offline, permission-denied (microphone) and low-battery state.

Live is the most important screen in the product. Spend the most care on
it: from arm's length in a dark church, the volunteer must see within one
second whether things are fine, and if not, the one thing to do. It must
also show, calmly, that Etí is listening, what it hears playing, and the
moment in the service; carry the ask, act, check loop; and keep the
evidence behind each judgement one tap away for experienced engineers.

## 6. Proof that it works every time

None of this is optional, and the pull request shows the results:

- **End-to-end tests (Playwright) for every flow in section 4**, plus the
  listening flow using the existing audio fixtures: first open, Google
  path (with a mocked Google response), email create, sign in, wrong
  password, sign out, guest, guest to account, migration of old setups,
  add, rename, duplicate, delete venue and setup, switching, profile,
  delete account, and a full Live session through a fix and its check.
- **Visual references for every screen and state, in both themes,** at
  360 and 412 px wide, captured from the built screens and checked by
  design-check at the existing thresholds. Show them to Daniel as a contact
  sheet in the pull request.
- **Motion:** tests that animations finish, that an interrupted animation
  settles in the right place, and that reduced motion swaps to fades.
- **Resilience:** no console errors or warnings in any test; every screen
  survives a reload mid-flow; storage full or unavailable shows a clear
  message instead of breaking; offline works everywhere except Google
  sign-in, which says so.
- **Accessibility:** contrast checked automatically in every theme, every
  control at least 44 px, every control labelled for screen readers,
  keyboard reachable on desktop, focus visible.
- **Speed:** the budgets in docs/plan.md section 11 still hold; the
  first-screen script size check still passes.

## 7. When you finish

- Merge nothing yourself. Daniel merges.
- In the pull request: the Cloudflare preview link at the top, the contact
  sheet, the design decisions in short, the inventory with every line
  ticked, test results, and a short list of what Daniel must do (create the
  Google client ID with docs/google-sign-in.md, then choose a database).
- Add anything that belongs to the Android build (native Google sign-in,
  system bars for new screens) to docs/native-batch.md, so the one
  reinstall carries it.
