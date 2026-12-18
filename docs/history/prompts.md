# Prompts for each phase

Paste one prompt at the start of each phase. Each one ends with a gate, so nothing moves on until the exit criteria pass.

## Session opener (use at the start of every session)

```
Read CLAUDE.md, docs/plan.md and docs/progress.md. Tell me which phase we are
in, what is done, what is left, and propose the next one or two tasks of half a
day or less each. Wait for my go before writing code.
```

## Phase 0: Foundations

```
We are starting Phase 0 of docs/plan.md for Etí. Set up the monorepo exactly as
section 6 describes:

1. npm workspaces with packages/dsp, packages/engine, packages/knowledge,
   packages/mixers, packages/ml, apps/web, workers/brain, tools/replay,
   training/. Strict TypeScript config shared at the root.
2. apps/web: Svelte 5 + Vite PWA with a service worker and web app manifest
   (name Etí, short name Eti). Apply the approved design tokens: background
   #0e0e0c, text #ecebe6, dim #b4b1a9, panel #1a1a17, rules #2c2c28, accent
   #ff5a1f only for things that need action, Familjen Grotesk self-hosted.
   One screen for now: a "Start listening" button that asks for the mic with
   echoCancellation, noiseSuppression and autoGainControl all false, and shows
   the sample rate and the constraints the browser actually applied.
3. Vitest in every package. In packages/dsp, a test helper that generates
   sine, pink noise, impulse with known decay, and a synthetic feedback tone
   with known exponential growth, at a given sample rate.
4. tools/replay: a Node script that reads a WAV file and streams it through a
   placeholder engine in blocks, printing timestamps. This is how we will test
   the engine without being in a church.
5. GitHub Actions: on every push run lint, type-check, tests and the web
   build. Fail on any error.
6. wrangler.jsonc for Cloudflare Workers static assets serving apps/web/dist,
   with an empty previews block so branch previews work.
7. docs/ already holds plan.md, plan.pdf, problem-bank.md and prompts.md. Add
   docs/progress.md (a short running log), docs/later.md if missing, and
   docs/decisions/0001-stack.md recording why this stack.

Exit criteria for Phase 0: CI is green, the preview link opens on my phone,
tapping Start listening shows the mic is live with processing off, and the
replay script runs on a test WAV. Do it in small PRs. Stop and show me each
preview before moving on.
```

## Phase 1: Hear

```
Phase 1 of docs/plan.md. Build the listen guard and the DSP core, then wire the
Live screen to real data.

In packages/dsp, each with tests against synthetic signals:
- windowed FFT and smoothing into 1/3-octave and 1/6-octave bands;
- K-weighted momentary and short-term loudness (ITU-R BS.1770), A and C
  weighting, Leq over 1, 10 and 60 minutes;
- low-end split: sub region, kick transients, sustained bass;
- sibilance band energy relative to the voice band;
- feedback tracker: peak picking, peak-to-average, peak-to-harmonic and
  peak-to-neighbour power ratios, persistence over frames, and exponential
  growth rate. It must flag the synthetic feedback tone and must not flag a
  sustained musical note or a chord.

In packages/engine: the listen guard (clipping, silence, handling noise,
covered mic) producing a confidence value.

In apps/web: the AudioWorklet that runs the DSP, and the Live screen meters
from the approved design (room level, feedback risk, tone curve, low end).
Add a session recorder that saves a WAV locally so I can upload recordings for
replay tests.

Exit criteria: feedback tracker catches an induced ring within 1 second and
raises no false alarm over two full recorded services in replay; meters match
a reference SPL app within 2 dB; audio thread under 30% of its budget on my
Galaxy S21 FE.
```

## Phase 2: Room

```
Phase 2 of docs/plan.md. Build Setup, Mixer and Soundcheck from the approved
design.

- packages/mixers: a JSON schema for mixer profiles (channels, EQ bands and
  whether each is fixed or sweepable, gain range, aux and bus names, knob
  markings) and profiles for Behringer XR18, Behringer Xenyx, Yamaha MG,
  Mackie ProFX, Soundcraft EFX, plus a generic profile.
- Soundcheck: exponential sine sweep (Farina method), played three times;
  deconvolve to an impulse response; RT60 by Schroeder backward integration;
  frequency response in 1/3 octaves; a repeatability check that only accepts
  results when the three passes agree within 1 dB per band.
- Phone check: covered mic, handling noise, and a test for leftover phone
  processing (gain riding or band limiting).
- Store setup and room results in IndexedDB.

Exit criteria: three passes agree within 1 dB per band in my church; a
first-time user finishes setup in under 5 minutes.
```

## Phase 3: Recognise

```
Phase 3 of docs/plan.md. Run YAMNet in the browser with ONNX Runtime Web,
extract 1024-dim embeddings every 0.96 s, and train two small heads:
- moment: sermon, prayer, praise, worship, choir ministration, solo with keys,
  offering, announcements, silence or crowd;
- instruments: presence and relative level for the inputs in Setup.

Build the training pipeline in training/ as notebooks I can run on Kaggle from
my phone: room-and-speaker augmentation, splits by church (test churches never
appear in training), and export to ONNX.

Build the state tracker in packages/engine: first guess within 1 s, confirmed
within 3 s, with hysteresis so one drum fill or a short spoken line does not
flip the moment.

Build a simple labelling page so I can label recorded clips on my phone.

Exit criteria: moment accuracy at least 90% on held-out services, confirmed
within 3 s; instrument presence at least 85% for core instruments. Report the
confusion matrix.
```

## Phase 4: Advise

```
Phase 4 of docs/plan.md, and docs/problem-bank.md.

- packages/knowledge: the problem schema, all version 1 entries from the
  catalogue (draft them, I will review each one), combination rules, the
  phrase bank, and the sentence builder with mixer-aware place and amount
  phrases.
- packages/engine: the decision layer (score = severity x confidence x
  fixability, feedback first), one fix at a time, before and after
  verification, cool-down after big changes, undo on worse.
- apps/web: Fix now with "I did it", Show me where, and tap to learn, from the
  approved design.
- workers/brain: Cloudflare Worker holding the Claude API key as a secret;
  strict JSON schema for requests and responses; rejects any recommendation
  not tied to a measured problem and a real control; monthly and per-device
  caps; model names in config.
- An evaluation set of at least 50 situations from replays, with my expected
  answer for each, and a script that scores the engine and the AI against it.

Exit criteria: at least 80% agreement with my answers, zero unsafe
recommendations, and the app gives complete advice with the network off.
```

## Phase 5: Remember

```
Phase 5 of docs/plan.md. Church memory, the after-service report (loudness over
time with moments, fixes and results, next Sunday's list), share and PDF, and
every failure state from section 10 with the approved wording. Run a full
recorded service through replay and check the report against it.
Exit criteria: a full service runs with no crash and the report is correct.
```

## Phase 6: Android and pilot

```
Phase 6 of docs/plan.md. Wrap apps/web with Capacitor. Add a microphone
foreground service (Android 14 service type microphone, the
FOREGROUND_SERVICE_MICROPHONE permission, started while the app is visible)
and native capture with AudioSource.UNPROCESSED, falling back to
VOICE_RECOGNITION. Build a signed APK in GitHub Actions on every tagged
release so I can install it from a link. Add opt-in, numbers-only usage logs
for the pilot.
Exit criteria: listens through app switches and screen lock for a full
3-hour service on my phone; battery use under about 8% an hour.
```

## Phase 7: Launch readiness

```
Phase 7 of docs/plan.md. Play Store listing and the foreground service
declaration, privacy policy under the Nigeria Data Protection Act 2023,
consent flow for the recording programme, onboarding, in-app support link,
and a product page on the Tesh Labs site that only states what is built.
```

## Review checklist (paste before you merge anything)

```
Before I merge: list what changed, show the tests that cover it, confirm CI is
green, confirm nothing from a later phase slipped in, and tell me anything you
are unsure about.
```

## Rework (December 2026)

The full prompt is in `docs/prompt-rework.md`. Paste:

```
Read docs/prompt-rework.md and build it exactly as it says, as seven stacked PRs, without waiting for answers.
```

## Review fixes (December 2026)

After the review of PRs #32 to #38. Paste:

```
Read docs/prompt-review-fixes.md and do every item exactly as it says, then report with the checklist in section 12.
```
