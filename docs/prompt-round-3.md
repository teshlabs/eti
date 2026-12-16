# Master prompt, round 3: a real product that hears every instrument

This is the only prompt for this session. Read it fully, then read CLAUDE.md,
docs/prompt-master.md, docs/prompt-product-redesign.md, docs/design-v3.md,
docs/instrument-recognition.md and docs/bench-results* in teshlabs/eti.

Start from the branch of PR #59 (ccr-11ec6693-xsxokm), which holds the last
round's work and is not merged. Build on it in your own branch and open your
own pull request within the first ten minutes; it supersedes PR #59. Daniel
merges.

Everything in docs/prompt-product-redesign.md and
docs/prompt-instrument-recognition.md still applies. This prompt says what
the last round got wrong, and raises the bar.

## Your role and the standard

Daniel is handing you full ownership: you act as the product's CEO, CTO,
engineering lead and senior engineer at once. You plan, design the
architecture, build, test, find and fix bugs in every system, make every part
work with every other (the listening engine, the recogniser, storage,
accounts, the screens, the motion), and take the hard decisions yourself. Treat
this as a high-stakes product for a company like Apple or Google: the maths
must be right, the code strong, efficient and fast, every claim a verified
fact. Research before deciding, and keep improving on what you find.

### Do no harm

- **No downgrades.** Nothing that works today gets worse, slower or less
  accurate. Measure before and after every change that could affect speed,
  accuracy or reliability, and keep the numbers in the pull request.
- **Everything reversible.** Small commits, one idea each, never rewritten
  history, never force-pushed. Big swaps (a new embedding model, a new
  recogniser, a new storage layout) ship behind a switch with the old path
  kept as a working fallback until the new one is proven, so either can be
  turned back without surgery.
- **Data is sacred.** Any change to what is stored comes with a migration
  and a test on real-shaped old data; nothing a user saved is ever lost.
- **Main stays releasable**, and a merge reaches real phones by self-update
  within minutes, so treat every merge as a release.
- **Facts only.** Report what you measured and how. Anything not verified is
  labelled as not verified. No rounding up.

### Who it is for, and how it is used

Let these drive every decision, from layout to thresholds:

- **Sunday, 40 minutes before service.** A volunteer arrives, opens Etí,
  picks the venue, places the phone where the congregation sits, does the
  room check and the line check while the band warms up. It must be quick,
  calm and impossible to get wrong, often on a small mid-range Android phone
  with a weak connection.
- **During service.** Loud praise with full band and percussion; a worship
  ballad with handheld mics close to the wedges, where feedback is most
  likely; preaching, where the voice must be clear; offering with playback
  from the aux; a choir piece. The volunteer glances at the phone for a
  second at a time, in a dim room, while also watching the stage. Danger
  must be unmissable; everything else calm.
- **After service.** A short report: how it went, what was fixed, what to do
  before next Sunday.
- **Two kinds of user.** A nervous first-timer who needs one plain
  instruction, and an experienced engineer who wants the evidence. Both are
  served without cluttering the other.
- **Other rooms.** The same person in a youth hall with a small analog
  mixer, or an event hall for a wedding. Concerts are not supported yet.

### The demos it must win

- **The sixty-second demo** to a pastor or church media head: open the app,
  start listening during a rehearsal, Etí names what is playing and gives
  one clear fix, the volunteer does it, Etí confirms it worked.
- **The trust moment:** Etí warns about feedback before it rings, and the
  room never hears it.
- **The number:** one honest, verifiable accuracy sentence about what Etí
  hears, that holds up when someone asks how it was measured.

Build so that each of these works every time on a mid-range phone.

## 0. How to work this time (lessons from the last round)

- **Check downloads first.** Before anything else, fetch one file each from
  huggingface.co, zenodo.org, freesound.org (a Freesound key is attached to
  freesound.org requests as a network secret) and upload.wikimedia.org. Send
  a descriptive User-Agent, respect rate limits, retry with backoff. If one
  fails, report at once the exact error and whether it came from the site or
  the network proxy, then try another route (a mirror, a different host for
  the same dataset, the site's API) before giving up on it.
- **Never stop at "not possible".** When something fails, try at least three
  different approaches and write down each one and its result. Stopping is
  only allowed with that evidence.
- **Push as you go.** Commit and push after every milestone, so nothing is
  lost. Keep docs/progress.md current: what is done, what is next. If you
  are running out of room, push, write exactly what is left in
  docs/progress.md, and say so in the pull request; the next session
  continues from it.
- **Install what the tests need** (onnx and anything else) and run every
  suite, Python included. A test skipped for a missing dependency counts as
  failing.
- **Green before you report.** Capture the visual references only after the
  last change to the screens, then run design-check. Trigger the Android
  workflow on your branch (workflow_dispatch) so the native build compiles.
  The pull request is not done until every check is green.
- **Cite research.** Every claim about how other products look, or about a
  model or dataset, carries a link.

## 1. The design: from clean template to a real product

### What the last round got wrong

- Bright default blue on grey rounded cards. It reads as a generic app
  template, the "AI-made" look Daniel banned, not a serious audio product.
- Live, the heart of the product, never showed its important states in the
  review pictures: a fix to do, what is playing, all good, that fixed it.
  The pictures show four empty "Nothing playing" tiles instead.
- Home still lists Rename and Copy as rows instead of a switcher sheet; the
  venue is not prominent.
- Jargon ("Ears: Needs calibration"), a repeated "Hold still" message, and a
  battery-saving state drawn as heavy grey slabs.

### What to do

1. **Research with sources.** Study how Dolby, DTS Sound Unbound, Sonos,
   Teenage Engineering, Ableton Note and serious audio hardware (meter
   bridges, digital mixer screens, tuners) present themselves: colour,
   type, density, how they show levels and state, how they feel like
   instruments. Write principles, with links, in docs/design-v3.md. Copy no
   brand's assets or exact styling.
2. **Three directions, then choose.** Before building, render three
   genuinely different visual directions on Home, Live with a fix to do,
   and Live with feedback, in both themes. Judge each against Daniel's three
   tests in order (easy to understand, good to look at, works every time)
   and the ban list (no default blue, no gradients, no glass as decoration,
   no cards inside cards, no emoji, nothing like a streaming app). Pick one,
   say why, and put all three in the pull request.
3. **Strong starting points, to beat or justify:**
   - A true near-black and a warm paper white, not blue-grey.
   - One signature accent that is not a stock blue and means only "act now".
   - Status colours borrowed from audio gear (good, caution, danger), always
     with a word or shape too, never colour alone.
   - A type pairing with character, openly licensed, with tabular figures
     for live readings.
   - Surfaces separated by space and thin rules, not boxed cards.
   - Instrument-grade visuals: segmented meters, a calm living listening
     indicator, the ear mark used with intent.
4. **Live is the product.**
   - One instruction, large, readable at arm's length: where, what, how much.
   - What is playing, live: the instruments Etí hears, with how sure it is,
     changing as the band changes. Not four empty tiles.
   - Waiting is one calm line, not a grid of blanks.
   - Ask, act, check: after "I did it", show that Etí is checking, then the
     result, and a sense of the service getting better.
   - Danger takes over the screen instantly.
   - The evidence (levels, bands, what was heard, why) is one tap away.
5. **Home:** the venue name first, one main action, and the venue and setup
   switcher as a sheet.
6. **Plain words everywhere.** No "Ears", no internal names.
7. **Review loop.** After building, render every screen and state in both
   themes, list every place that fails a test or the ban list, fix it, and
   repeat until a full pass finds nothing. The contact sheets must include
   every Live state.

## 2. Recognition: from 6 instruments to the whole church

### What the last round got wrong

- 0.67 hours of audio from 551 clips. Only 6 instruments claimed; 14 with
  no test material at all (saxophone, flute, clarinet, cello, double bass,
  congas, djembe, choir and others).
- The physics check is not wired in, and the engine still reads the old 13
  groups.

### What to do

1. **Data at scale, legally.** Use openly licensed sources and record every
   licence in docs/data-sources/. At least:
   - Versilian Community Sample Library (CC0, orchestral, world and
     experimental instruments), Virtuosity Drums (CC0 drum kit and
     auxiliary percussion including shaker), FreePats world percussion
     (CC0), Karoryfer libraries marked CC0.
   - NSynth (CC BY 4.0, over 300,000 notes from over 1,000 instruments,
     mirrored on Hugging Face).
   - FSD50K (CC0 and CC BY clips only), Freesound through its API with the
     key, Wikimedia Commons, OpenMIC-2018 (CC BY), Medley-solos-DB, Slakh2100.
   - Non-commercial licences only for evaluation, never for shipped weights.
   - Never YouTube or any source whose terms forbid it.
2. **Render church music, not just collect clips.** Write a generator that
   composes church arrangements as MIDI (worship ballads, praise, Afro-gospel
   grooves with shekere, agogo and talking-drum patterns, hymns with organ,
   choir pieces, preaching over a pad) with realistic tempos, voicings,
   entrances and exits, and renders every part through the sample libraries
   (an SFZ player such as sfizz, or FluidSynth). Then the PA, church room,
   phone and congregation chain from the last round. This gives unlimited,
   exactly labelled multi-instrument audio. Target at least 50 hours, and at
   least 2 hours for every instrument in the church list, split by source
   recording and sample library so nothing is both trained and tested on.
3. **A stronger ear.** Evaluate EfficientAT's mn10_as (a MobileNetV3 of
   about 4.9 million parameters scoring about 0.47 mAP on AudioSet, against
   about 0.31 for YAMNet) and its smaller variants as the embedding model.
   Check the licence, export to ONNX, measure speed and memory against the
   budgets in docs/plan.md section 11 on a mid-range phone profile. Adopt it
   if it wins on Church Bench within budget; otherwise keep YAMNet and show
   why.
4. **Train, fuse, wire.** Train the heads on the chosen embeddings with the
   rendered and collected data. Wire the physics check into the live
   recogniser. Move the engine and every screen to the new instrument
   entries. Use line-check fingerprints per venue. Calibrate probabilities.
5. **Iterate until it is good.** After each bench run, publish the confusion
   matrix, take the five worst entries, fix their data, features or
   thresholds, and run again. At least five rounds, or until the targets are
   met.
6. **Targets.** Every entry in the church instrument list has test material.
   At least 20 entries named at 80% precision or better, with at least 50%
   recall when the instrument is within 6 dB of the loudest part. Report
   honestly any entry that misses, with the evidence and what would fix it.
7. **A real-music check too.** Also score on real recorded mixes (OpenMIC-2018,
   and IRMAS if its licence allows evaluation), not only rendered ones.
8. **Keep the engine safe.** The replay eval keeps 100% agreement and 0
   unsafe at every commit.

## 3. Report once, at the end

- The pull request link and the Cloudflare preview link, at the top.
- Contact sheets of every screen and every Live state, both themes, and the
  three design directions.
- The accuracy table on Church Bench and on real mixes, per instrument,
  before and after, and the one public sentence the numbers support exactly.
- Every check green, including the Android build. Anything not done, said
  plainly, with what was tried.
