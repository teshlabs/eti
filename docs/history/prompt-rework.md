# Rework prompt: setups, inputs, mixer families, plain words, new UI, balance, clarity

Written 10 December 2026 for Claude Code. Daniel pastes one line that points here.
Read this whole file before writing code. It builds on main as merged on 10 December
(phases 0 to 6).

## 0. Read first

Read these in this order: `CLAUDE.md`, `docs/plan.md`, `docs/answers.md`,
`docs/problem-bank.md`, `docs/design.md`, `docs/progress.md`, `docs/later.md`.

`docs/answers.md` holds Daniel's decisions on all 36 open questions. It is binding. Where
this prompt and `answers.md` disagree, this prompt is newer and wins. Where either one
disagrees with `docs/plan.md`, they win; update the plan to match.

## 1. What Etí is now aiming at

Etí is becoming a product for churches first, then event halls and studios. A phone held
where the people sit listens to the room and tells whoever is at the mixer what to change,
on their own mixer, in plain words, one step at a time. Then it checks whether the change
worked. The person at the desk may be a first-time volunteer or a trained engineer. Every
screen must work for both of them:

- **For the volunteer:** one plain answer they understand at a glance.
- **For the engineer:** the numbers, one tap away and never in the volunteer's way.

The stakes are high. A wrong or late instruction during a service is heard by everyone in
the room. Feedback that is caught late hurts ears. A confident wrong answer loses the
volunteer's trust for good. Build every part as if a church depends on it on Sunday,
because one will.

## 2. How to work

- **Do not wait for answers.** Daniel wants speed and is not available to answer
  questions mid-build. Decide with `answers.md`, this file and the research in section 12.
  Only for a decision that truly cannot be made from those: write it under a new heading
  "Rework questions" in `docs/questions.md`, pick the safest default, note the default
  next to the question, and keep going.
- **Delivery.** Work as stacked pull requests, one idea each, in the order of section 3.
  Each PR is based on the one before it. The first is based on main. Each PR must:
  - pass lint, the type check, the tests, the replay suite and the web build;
  - pass the Android debug build, from PR 1 onwards;
  - have a plain description: what changed, why, what is still provisional, and what
    Daniel should look at on his phone.
- **Screenshots.** Any PR that touches the UI includes screenshots at 390 px wide of every
  screen it changes, taken in headless Chromium.
- **Rules that still apply in full:** everything in `CLAUDE.md`. That means TypeScript
  strict, no `any` in dsp, engine and knowledge, and no browser imports in packages/dsp
  and packages/engine. It means tests with known answers for every DSP function, and a
  test for every bug fix. It also means no emojis anywhere, no secrets, and audio never
  leaving the phone. Commits are authored as Daniel Omotesho
  <250134637+danielomoteshohacks@users.noreply.github.com> with plain messages.
- **Logging.** Update `docs/progress.md` in each PR (newest first, one entry). Move
  anything you decide not to build now into `docs/later.md`.
- **Old data.** Never lose data a church already saved. Every storage change is a numbered
  IndexedDB migration with a test that opens the old shape and reads it in the new one.

## 3. The pull requests, in order

1. `rework/1-behaviour`: the decisions in `answers.md` that need no new UI (section 4)
2. `rework/2-setups-and-inputs`: saved setups, the new input list, venue type (section 5)
3. `rework/3-mixer-families`: mixer families and the "Other" flow (section 6)
4. `rework/4-plain-words`: the sentence builder in Daniel's voice (section 7)
5. `rework/5-ui`: the new design across every screen (section 8)
6. `rework/6-balance`: hearing balance from one phone (section 9)
7. `rework/7-clarity`: "Can people hear the words?" (section 10)

Open PR 5 as a draft as soon as the new Live screen and Setup render, with screenshots, so
Daniel can react early. Keep working on 6 and 7 meanwhile.

## 4. PR 1: behaviour from answers.md

- **One Speaking moment.** Replace `sermon` and `announcements` with one moment,
  `speaking`, with the label "Speaking" and the range 70 to 82 dB(A).
  - Remove the 4-minute rule in `packages/engine/src/moment-tracker.ts`, its option
    `announcementsMaxSeconds`, and their tests.
  - Update `MOMENTS` and `MOMENT_WORDS` in `packages/ml/src/interim.ts`, the targets in
    `packages/engine/src/targets.ts`, the Live moment switch, the report, and
    `resolveChannel` in `packages/knowledge/src/sentence.ts`.
  - Saved services that hold `sermon` or `announcements` must still open and must show
    "Speaking". Map them on read and test it.
- **Speed.**
  - Feedback is never delayed by a check in progress or a pause. Keep that as a test.
  - Replace the 20-second cool-down (`coolDownSeconds` in
    `packages/engine/src/decide.ts`): 6 seconds after small moves, 8 seconds after moves
    of 3 dB or more and after any fader move.
  - The before/after check uses the same 6 or 8 seconds. The clamp
    `Math.max(8, ...)` near the `window_s` handling must allow 6.
  - Persistence times (`persists_s` in the problem YAML): distortion 2 s; ear safety and
    level 5 s; tone, balance and low end 6 to 8 s. Feedback keeps its own sub-second
    tracker.
  - Prove with the replay suite that a single drum fill or one loud note still does not
    start a fix. Add a replay case for it if none exists.
- **Priority.** Replace the alphabetical tie-break with ranking by relevance to the
  moment.
  - Score = severity x confidence x fixability x relevance(moment, problem).
  - Relevance comes from a small table in `packages/knowledge` that says what matters most
    in each moment:
    - Speaking: the voice is clear, loud enough and not harsh.
    - Worship, praise and choir: the lead voice or choir first, then band balance, then
      tone.
    - Prayer: the voice, then hiss and hum.
  - Fixed order above relevance: feedback, then the system distorting, then ear safety.
  - Add hysteresis. The problem on screen stays until another one scores at least 25%
    higher, or it clears. Advice must not flip between two problems.
  - When scores tie exactly, the one with the higher relevance wins. Only then the id, so
    replays stay deterministic.
  - Test each rule.
- **Prayer.** Keep working through prayer. "Waiting for the music" is only for silence and
  crowd noise. In the interim rules, also treat loud speech by many voices together over
  keys or music as prayer. Mark it provisional.
- **Android.**
  - Add a Stop action to the "Etí is listening" notification.
  - Replace the Capacitor icon with the current Etí logo from `apps/web/public/` (icon.svg
    and the PNGs). Use it as is; do not redraw it. Generate the Android adaptive icon
    layers from it.
  - Ask for notification permission, but never block listening if it is refused.
- **Reasoner.** Keep the per-address limit and Turnstile, because they protect the key.
  Move the spending caps into config with generous defaults, and add a comment that the
  budget question waits until launch.

## 5. PR 2: saved setups, the new input list, venue type

**Setups.** A church can keep several setups, for example "Main church", "Youth hall",
"Lagos branch" or "Saturday event".
- Each setup holds its own inputs, mixer, gear, channel map, room measurement,
  calibration offset and service history.
- Home shows the setups. Opening one makes it the current setup, and Live, Soundcheck and
  Report all use the current setup.
- Add, rename, duplicate ("Copy this setup") and delete, with a confirmation that names
  the setup.
- Store setups locally (IndexedDB). Shape them so a later account system can sync them:
  each has a stable id, a `createdAt`, an `updatedAt`, and no references outside itself.
  Accounts are not in this PR; add them to `docs/later.md`.
- Migration: the existing single setup becomes one setup, named after the old
  `churchName`.

**Venue type.** Each setup has a type: Church, Event hall or Studio. For now the type only
changes words:
- "the congregation" becomes "the audience" or "the room";
- Worship and Praise become "Slow songs" and "Upbeat songs" outside a church;
- Speaking stays "Speaking".

Studio-specific features (near-field monitors, no audience position) go in
`docs/later.md`.

**What the main speakers are called.** A setup setting with Main, House, FOH or PA
(default Main). Every sentence uses that word. Daniel's church says "house".

**Inputs.** Replace `SETUP_GROUPS` and the role list in `apps/web/src/lib/setup.ts` and
`apps/web/src/lib/mixer-setup.ts` with this catalogue:
- Show instrument names only, never the word "mic". The app knows in the background which
  inputs are microphones.
- People add only what they have. A category shows its items as add buttons, and an added
  item gets a count stepper. Nothing is pre-filled except one Main voice.
- Offer a "Typical church band" quick fill: Main voice, 2 backing voices, keyboard, bass
  guitar, kick, snare, 2 overheads, talking drum.

| Category | Items (each with its own count unless noted) |
| --- | --- |
| Voices | Main voice (exactly one input; the pastor and the lead singer use it, so it has no count), Backing voices, Choir |
| Drums | Kick, Snare, Hi-hat, Toms, Overheads or cymbals |
| Keys | Keyboard or piano, Organ |
| Strings | Electric guitar, Acoustic guitar, Bass guitar, Violin, Cello |
| Brass and wind | Trumpet, Saxophone, Trombone, Flute |
| Percussion | Talking drum, Congas, Djembe, Shekere |
| Playback | Laptop, Backing tracks |
| Speakers (counted apart) | Main speakers, Subwoofers, Stage monitors |

- Keyboard or piano, Electric guitar, Acoustic guitar, Bass guitar and Violin can each be
  Direct (DI) or Miked. Ask once per item with two plain buttons, "Plugged in" and
  "Miked", with DI shown in small text for engineers. Store it per input, because it
  changes the advice: a miked guitar can feed back and pick up the room, a DI guitar
  cannot.
- Keep "Add something else" for extras.
- Migration from the old roles:
  - `pastor` and `lead` become the one Main voice; `backing` becomes Backing voices.
  - `kit` cannot be split by guessing. Keep it as "Drums (not split yet)" and show a
    one-line prompt on Setup: "Tell Etí which drum mics you have."
  - Map everything else by name. Test the migration.

The engine's roles (`CHANNEL_ROLES` in `packages/knowledge/src/types.ts`, `ROLE_OF` in the
situation builder) follow this catalogue.
- `likely_mic` resolves to the Main voice in Speaking, to Choir in a choir moment, and to
  the Main voice otherwise.
- Problems that used pastor or lead now use the Main voice. Update every problem YAML and
  the 57 evaluation situations to match. The scoring script must still run, and the
  agreement figure may move; say by how much in the PR.

## 6. PR 3: mixer families

Replace the eight profiles with families, so the words match the board in front of the
volunteer.
- Bump the profile schema to version 2 in `packages/mixers/profile.schema.json` and
  `types.ts`. Add these fields:
  - `family`
  - `app` (the control app name, for digital desks)
  - `vocabulary`: what this board calls the main output, the low cut, the gain, the EQ
    bands and the aux sends
  - `channelEq` and `mainEq`, described separately
  - `oneKnob` (Yamaha 1-knob EQ and COMP)
  - `specSource`: the URL of the manual or spec sheet each figure came from
- Keep `verified` meaning "checked on a real desk by a person". Every profile starts
  `verified: false`. Daniel checks the XR18 first.
- Take every frequency and range from the maker's manual or spec sheet and put the URL in
  `specSource`. Where you cannot find a figure, leave the band `sweep` with the widest
  sensible range, set a `todo` note, and list it in the PR. Never guess a fixed frequency.

**Families and models**, grouped as Daniel listed them. Starting facts from section 12 are
marked R; check each against the manual anyway.

- **Analog**
  - Yamaha MG (MG06X to MG20XU). R: HIGH 10 kHz shelf, MID 2.5 kHz peak, LOW 100 Hz shelf,
    each +/-15 dB. Mono channels on the larger models sweep the mid from 250 Hz to 5 kHz.
    HPF at 80 Hz. One-knob COMP on mono channels.
  - Mackie ProFX (v2 and v3) and Mackie VLZ. R for ProFX: LOW 80 Hz shelf, MID 2.5 kHz,
    HI 12 kHz. On ProFX16v2, 22v2 and 30v2 the mono mid sweeps from 100 Hz to 8 kHz.
    Check v3 and VLZ in their manuals.
  - Soundcraft EPM and Signature. R: EPM mono channels have a 3-band EQ with swept mid,
    stereo channels have 2 bands. Signature 10 and 12 have 60 Hz, a mid swept from 140 Hz
    to 3 kHz, and 12 kHz. Signature 16 and 22 have 4 bands with two swept mids.
  - Behringer Xenyx. R: 3-band British EQ with a 75 Hz low cut on the X1204USB. QX models
    have a 2.5 kHz mid; UFX mono channels sweep the mid.
  - Allen & Heath ZED. Use the manual.
  - Powered mixers: a generic analog family with a fixed mid and no aux for the sub.
- **Behringer and Midas digital**
  - X32, M32, XR18, XR16, WING. R for XR18: low cut and a fully parametric 4-band EQ on
    every input; Main LR and the 6 aux buses take a 6-band parametric or a 31-band graphic
    EQ. App: X AIR Edit or Mixing Station. Check X32, M32 and WING in their manuals.
  - FLOW 8. R: 4-band EQ and compressor on every channel; the main and monitor buses have
    a 9-band parametric EQ and a limiter. EZ-Gain sets gain automatically. App: FLOW Mix.
- **Allen & Heath digital: Qu, SQ, CQ.** R: inputs have HPF, gate, 4-band PEQ and
  compressor; mixes have PEQ, graphic EQ and compressor. The newer Qu-5, Qu-6 and Qu-7
  have a Feedback Assistant on mixes, so the advice can point to it.
- **Yamaha digital: TF, DM3, LS9, CL.** R: 4-band PEQ on inputs and outputs, HPF on
  inputs. TF and DM3 have 1-knob EQ (Vocal or Intensity) and 1-knob COMP, which is the
  simplest instruction for a volunteer. TF has a graphic EQ on its output buses.
- **Others: PreSonus StudioLive, Soundcraft Ui and Si.** Use the manuals.
- **"Other" fallback.** Ask four questions, then build a profile from the answers:
  - Is it a desk with knobs, or controlled from a phone or tablet?
  - How many tone knobs does a channel have (2, 3 or 4)?
  - Is there a knob that picks the middle frequency?
  - Is there a graphic EQ on the main speakers?

The Mixer screen picks family, then model, then shows the channel map built from Setup,
which the volunteer can correct.

## 7. PR 4: the sentence builder, in Daniel's voice

Daniel's words for how a volunteer talks: "increase the gain", "increase house", "reduce
piano". Plain verbs, the instrument's name, a relative amount. Rewrite
`packages/knowledge/src/sentence.ts` and `phrases.ts` around that.

- **One line for the volunteer:** verb, what, and how much, in words. For example:
  - "Reduce piano a little."
  - "Bring up the main voice a little."
  - "Reduce house a little." (using the setup's word for the main speakers)
  - "Cut some low end on the bass guitar."
  - "Turn down the stage monitor for the main voice."
  - "Switch on the low cut on backing voice 2."
- **One line for where, from the family profile.** For example:
  - XR18: "Channel 7, Keyboard: EQ, low mid, around 300 Hz."
  - Yamaha MG: "Channel 7, Keyboard: the MID knob."
  - TF: "Channel 7, Keyboard: 1-knob EQ."
- **An engineer line, hidden until "Show numbers" is on:** "-3 dB at 315 Hz, Q 1.4", or
  "-2 dB on the fader".
- **Amount words.** "A little" is about 2 to 3 dB, "a bit more" about 3 to 4 dB, and "a
  clear step" about 5 to 6 dB. Never more than the profile's `stepLimitDb`. Never clock
  positions unless the setup says the knobs sit at the middle. Analog knobs get "a small
  turn down"; faders get "a little" with the fingertip and thumb feel kept as a hint.
- **The why line.** Plain, at most 12 words, for example "The piano is covering the
  voice." The full explanation lives in Learn.
- **Learn screen:** what it means, why it matters, and where the control is on this
  family's board or app.
- **Tests:** golden sentences for at least the XR18, Yamaha MG, Mackie ProFX, TF, Qu and
  FLOW 8 profiles and the Other fallback, for the ten most common problems. Each line must
  respect the length limits.

## 8. PR 5: the new design

Daniel's brief: keep the logo (the white mark on black) exactly as it is. The current UI
feels low effort to him. It must become exquisite and deliberate, plain enough for any
volunteer, and trusted by engineers. Every element has one obvious job; nothing is
crowded.

**Principles.** Write these into `docs/design.md`, replacing what conflicts:
- **One answer per screen**, in the largest type on the screen.
- **Hierarchy by size and space,** not boxes inside boxes. Use fewer cards, more air,
  hairline rules.
- **Colour has meaning or is absent.** Keep the palette in `docs/design.md`. Orange
  `#ff5a1f` appears only when the volunteer must act. A screen with nothing to do has no
  orange on it.
- **Words before numbers,** and numbers behind one switch, "Show numbers", which persists
  per phone. An engineer turns it on once and keeps it.
- **No decorative motion.** Changes in level animate only as fast as the meter's own
  ballistics, so movement always means sound.
- **Accessibility:** 44 px targets, 4.5:1 contrast, large-text safe, and the word always
  carries the meaning, never colour alone.
- **Type:** Familjen Grotesk, self-hosted. The answer at 30 to 34 px semibold, labels at
  13 px, body at 15 to 16 px. Use tabular figures for numbers.

**Live** (`apps/web/src/Live.svelte`), from top to bottom:
1. **A slim bar:** the logo mark, the setup name, the moment ("Worship"; tap to correct
   it), and a small listening dot.
2. **The answer**, which is the whole point of the screen. It is one of these, written
   with the PR 4 builder:
   - "Sounding good."
   - "Reduce piano a little."
   - "Feedback. Turn down the main voice now."
   - "Waiting for the music."
   - "Hold the phone still."

   Under it are the where line and two buttons, "I did it" and "Show me where".
3. **After "I did it":** a quiet progress line, "Listening for the change", for the 6 or
   8 seconds. Then the result in words: "That helped.", "No change.", "That made it worse.
   Put it back." or "Couldn't tell. The music changed."
4. **Four plain tiles,** each a word and a thin bar with a shaded "right" zone:
   - How loud
   - The voice (Clear, Buried, Harsh)
   - The band (Balanced, or the instrument that is off)
   - The low end

   Below them, the Ears line and the Feedback watch ("Calm", or "Ringing near 2.5 kHz").
   Tapping a tile opens its detail with the numbers.
5. **With "Show numbers" on:** LAeq over 1, 10 and 60 min; short-term loudness; dB(A) and
   dB(C); a 1/6-octave curve against the target, drawn like an RTA; feedback candidates
   with frequency and growth; the confidence and the reason.

**Home:** the setups, the last service's "Next Sunday" list for the current setup, the
past services, and "Start listening" for the current setup.

**Setup:** the catalogue from section 5, laid out as categories with add buttons. Use one
step per screen (What you have, Your mixer, Room check) with a clear way back.

**Mixer:** family, then model, then the channel map.

**Fix card, Learn, Report, States, About:** restyle to match. The Report headline uses the
same answer style.

**Approval.** Delete nothing from `docs/design/` until Daniel approves the new screens.
Add the new screens as screenshots in `docs/design/rework/`.

## 9. PR 6: hearing balance from one phone

This is the hard problem and Daniel's main wish after feedback: knowing that the keys are
buried, the drums are too much, or one sound is covering another. One phone in the seats
hears only the mix. Do not add deep source separation in the live path. Build balance in
three layers, each useful alone, each tested on synthetic mixes with known gains.

1. **Line check (new step in Soundcheck), "Teach Etí your band".** Each input plays alone
   for about 8 seconds while the phone listens from the seats: the main voice talks, then
   each instrument plays. From each one, learn a spectral template: a small non-negative
   dictionary of 1/6-octave or mel spectra, as heard through this PA in this room. Store
   the templates with the setup. Skipping is allowed; balance then says "Not sure" more
   often.
2. **Live estimate by supervised NMF.**
   - Every second, take the recent spectrum. With the dictionaries fixed, solve for
     non-negative activations: multiplicative updates, a few iterations, warm-started from
     the last frame.
   - The activation energy per input gives its share of the mix, and from that a relative
     level in dB. The reconstruction error and the recogniser's presence flags give a
     confidence.
   - Pure TypeScript in packages/dsp, no browser imports.
   - Acceptance tests: on synthetic mixes built from recorded or synthetic templates with
     known gains, plus room reverb and noise, the estimates must land within 2 dB for the
     main voice and within 3 dB for keys, bass and kick.
   - Budget: under 5% of real time on the build machine at one update per second. Measure
     it and add it to the speed test.
3. **Learning from the volunteer's own moves.** Each "I did it" on a channel is a
   controlled experiment: one input changed by a known amount. Fit that input's
   contribution per band from the before and after spectra, and use it to refine its
   template. Keep the refined templates in church memory so Etí gets better every
   Sunday.

**Targets for balance**, per moment, provisional and in `targets.ts`:
- In music, the main voice sits on top of the band by a small margin.
- In Speaking, the band is quiet or off.
- In choir, the choir leads.

Mark every number provisional, for tuning in the field. Then turn on, with confidence
gates, the balance problems that `docs/questions.md` item 11 listed as unmeasurable:
- keys covering vocals
- one instrument dominating
- drums dominating
- guitar or violin lost
- backing voices over the main voice
- talking drum too loud or too soft

When confidence is low the tile says "Not sure", as now, and no fix is offered.

Later, not in this PR: a small learned head that estimates each instrument group's level
straight from the mix, trained on synthetic church mixes made from multitrack stems (the
source-specific level estimation idea in section 12). Write the plan in `docs/later.md`,
including the licence check each stem dataset needs.

## 10. PR 7: can people hear the words

Build the "Can people hear the words?" tile that `docs/later.md` holds back.
- Estimate a speech transmission index (STI) during Speaking with the modulation transfer
  function method. Use the room's reverberation time per octave from the soundcheck
  sweep, and the speech-to-noise ratio from the speech level against the noise floor
  measured between phrases.
- Show a plain word (Clear, Mostly clear, Hard to follow) and the STI number behind "Show
  numbers".
- When it is low, the advice goes to the cause: too loud for the room's echo, low-mid
  build-up, harsh or dull voice, or the band too loud under speech.
- Without a soundcheck the tile says "Do the room check to see this."
- Test against rooms with known RT60 and SNR, where the STI can be computed by hand.

## 11. Also in scope

- **States screen:** update to match `answers.md` 21 and 22.
- **Report:** use Speaking; show the setup name; keep old reports readable.
- **`docs/later.md`:** add accounts and sync, studio mode, the learned balance head, and
  benchmarking a smaller AudioSet model (EfficientAT MobileNet) against YAMNet on the
  S21 FE.
- **Field checks:** keep "Field checks pending" honest; nothing is marked passed by you.

## 12. Research to build on

Read these before the PRs they inform. Paraphrase, do not copy text into the app.

- **Feedback detection:** van Waterschoot and Moonen, "Fifty years of acoustic feedback
  control" (Proc. IEEE, 2011), and "Comparative evaluation of howling detection criteria
  in notch-filter-based howling suppression" (JAES, 2010). Their sound examples combine
  PHPR, PNPR and IMSD criteria with suggested thresholds; check the existing detector's
  thresholds against them.
  - https://ftp.esat.kuleuven.be/pub/sista/vanwaterschoot/reports/08-13.pdf
  - https://lirias.kuleuven.be/retrieve/425246
- **Balance from a mix:** Ward et al., "Estimating the loudness balance of musical
  mixtures using audio source separation" (WIMP 2017). It reports about 1.2 LU RMS error
  for the best separation system, with vocals best. That is the bar our estimate aims
  near.
  - https://hagenw.github.io/pubs/ward_et_al-2017-estimating_loudness_balance_of_music_mixtures_using_source_separation.pdf
- **Source-specific level estimation without full separation** (for the later learned
  head): https://arxiv.org/abs/2105.02911
- **Light real-time separation, for reference only, not for the live path now:**
  Band-SCNet (Interspeech 2025) runs causally with 2.59 M parameters at 92 ms latency.
  - https://www.isca-archive.org/interspeech_2025/yang25d_interspeech.html
- **Speech intelligibility:**
  - IEC 60268-16 (STI)
  - Li and Cox, STI from running speech (JASA 2003):
    https://salford-repository.worktribe.com/OutputFile/1502580
  - Blind STI estimation (ICASSP 2018):
    https://research.adobe.com/publication/blind-estimation-of-the-speech-transmission-index-for-speech-quality-prediction
- **Ear safety:** the WHO Global standard for safe listening venues and events (2022)
  limits average levels to 100 dB LAeq over 15 minutes and asks for live monitoring.
  Etí's lower ceiling (95 dB(A)) stays. Base the Ears line on LAeq over 15 minutes, not
  instantaneous level.
  - https://www.who.int/news/item/02-03-2022-who-releases-new-standard-to-tackle-rising-threat-of-hearing-loss
- **What churches measure:** one large church targets 93 to 94 dBA averaged over the
  worship set, with peaks under 100. Another report measured about 82 dBA (traditional)
  and 85 dBA (contemporary) averages. Our worship and praise ranges sit in this span;
  keep them provisional.
  - https://help.life.church/a/1295700-spl-metering-best-practices-at-life-church
  - https://www.prosoundweb.com/?p=52451
- **How small a change people hear:** level JNDs are about 1 dB or less for music levels
  above 40 dB and above 100 Hz. That is why "a little" is 2 to 3 dB: clearly audible, not
  jarring.
  - https://arxiv.org/pdf/2307.00084
- **Mixer specs** (starting points for section 6):
  - Yamaha MG10XU manual:
    https://de.yamaha.com/files/download/other_assets/1/331001/mg10xu_en_om_c0.pdf
  - Yamaha MG family specs:
    https://europe.yamaha.com/en/business/audio/products/mixers/mg/specs.html
  - Mackie ProFX manual pages: https://www.manualowl.com/m/Mackie/ProFX8/Manual/346136?page=19
    and https://www.manualowl.com/m/Mackie/ProFX8v2/Manual/469903?page=12
  - Soundcraft Signature: https://soundtech.co.uk/professional-audio/soundcraft/signature-series
  - Soundcraft EPM: https://www.andertons.co.uk/soundcraft-epm12/
  - Behringer X1204USB: https://www.behringer.com/en/products/0601-ACW
  - XR18: https://www.zzounds.com/pagearea--61/item--BEHX18
  - FLOW 8: https://www.behringer.com/en/products/0603-aew
  - Allen & Heath SQ: https://support.allen-heath.com/hc/en-gb/articles/4402943261201-SQ-Working-with-Processing
  - Allen & Heath Qu-7 datasheet: https://www.allen-heath.com/content/uploads/2026/10/Qu-7_Qu-7D_TechnicalDatasheet_Iss3.pdf
  - Yamaha DM3 EQ: https://manual.yamaha.com/pa/mixers/dm3/rm/en-US/6346138123.html
- **Smaller tagging models, for the later benchmark:** EfficientAT (MobileNetV3 distilled
  from transformers on AudioSet). mn10_as has about 4.9 M parameters.
  - https://github.com/fschmid56/EfficientAT

## 13. Done means

- All seven PRs are open, stacked, green, with screenshots where there is UI, and with
  progress entries.
- **Replay suite:**
  - no false feedback on the synthetic services;
  - rings caught;
  - balance estimates within the section 9 limits on synthetic mixes;
  - STI within 0.05 of the hand-computed value on the test rooms.
- **Budgets:** the speed test reports the full engine, including balance, under the
  section 11 budgets of `docs/plan.md` on the build machine. Note in the PR that the S21
  FE figure is a field check.
- **Final summary for Daniel:** a short message listing each PR, its preview link, and
  the three things he should try first on his phone at his church.
