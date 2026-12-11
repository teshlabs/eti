# Progress

A short running log. Newest first.

- 2026-12-10: Rework PR 1 (rework/1-behaviour). One Speaking moment replaces sermon and announcements (the 4-minute rule is gone; saved services and reports are mapped on read). Fixes are checked after 6 seconds, or 8 for faders and moves of 3 dB or more, and feedback is never held back. Persistence: distortion 2 s, ear safety and level 5 s, tone 6 s, balance and low end 8 s. Ranking is now the fixed order (feedback, distortion, ear safety), then severity x confidence x fixability x relevance to the moment, with a 25% hysteresis and ties going to relevance then id. Replay proves a 1, 2 or 3 second drum fill does not start a fix while the same sound held for 20 seconds does. Prayer also covers many voices praying aloud over keys or music (provisional). Android: Stop button on the notice (ends the service and makes the report), Etí icon and splash from the web logo, notification permission asked but never required. Reasoner caps default to generous values. Agreement with the draft answers moved from 93% to 96% with the new ranking; zero unsafe. Provisional: every persistence time, the relevance table and the 6 and 8 second windows (field).

- 2026-12-09: Code review fixes on branch phase-6, one commit each with a test that failed before. The before reading is taken from while the card was up, not just before the tap; feedback is offered at the front during a check and a cool-down, and acting on it ends the earlier check; a result is Couldn't tell when the moment changes or the overall level moves more than 4 dB, and that fix is not marked tried; clipping alone no longer silences feedback and too-loud advice; analog knob advice is a turn from where the knob is now, with a clock position only when the knobs are known to be at the middle; the reasoner Worker needs a per-address rate limit and a Turnstile app-check token; failed fixes are forgotten after a moment change or 15 minutes. Questions 32 to 36 added. The earlier answers to docs/questions.md were not found in this session (see the PR comment).

- 2026-12-09: Phase 6 (Android) code complete on branch phase-6. apps/android is a Capacitor 8 wrap of the web app. A foreground service of type microphone (started from a tap while the app is on screen) records with the UNPROCESSED source when the phone offers it, falls back to VOICE_RECOGNITION then MIC, holds a partial wake lock, and shows a persistent "Etí is listening" notice. A small plugin asks for permission and sends the sound to the web code in tenth-of-a-second chunks; the web side runs the same measuring engine in a worker and forwards the samples to the recogniser. The web capture now sits behind one interface with a browser backend and a native backend. GitHub Actions builds a debug APK on every push to phase-6 and a signed release APK on version tags (stops with a clear message if a signing secret is missing); docs/android-signing.md covers making and backing up the key from a phone. About has an optional numbers-only usage log, off by default, which can be shared or deleted. Nothing has been run on a phone: field checks pending (docs/later.md). Open questions in docs/questions.md.

- 2026-12-09: Phase 5 (Remember) code complete on branch phase-5. Engine: service log (small running totals and a coarse level line, saved as plain JSON), the report builder (headline, four numbers, loudness line with moments, fixes with results, next-Sunday list from rules, ear use), watchdog that restarts the engine within a second of a stall, the failure-state rules in the approved wording. Web: Home (church name, last Sunday's list, past services, pick up a running service), Report (chart, moments, fixes, next Sunday, ears, share and a hand-built PDF), church memory in IndexedDB, the service saved every 10 seconds, browser watchers for visibility, network, battery, processor pressure and microphone permission, an error boundary around Live. tools/replay: a full synthetic service (11 minutes, worship with a boomy sub, a loud stretch, two rings, a sermon, notices) replayed through the real chain with the report checked against the script, and again with the engine restarted halfway (same report). Fixed a card changing its words a second after it appeared. Field checks pending (docs/later.md). Open questions in docs/questions.md. Next: Phase 6 (Android) on branch phase-6.

- 2026-12-09: Phase 4 (Advise) code complete on branch phase-4. packages/knowledge: problem schema, validator, 50 problems as YAML (all marked draft-needs-daniel-review), 12 combination rules, phrase bank, and a sentence builder that speaks in the church's own mixer, channels and gear. packages/engine: situation builder and decision layer (severity x confidence x fixability, feedback first, one fix at a time, before and after check with Helped, No change and Worse with undo, 20 second cool-down, conflict guard). Web: Fix now cards with "I did it" and "Show me where", tap-to-learn screen. workers/brain: the reasoner Worker with strict schema, grounding against the bank and the real mixer, amount clamping, per-device and monthly caps, model names in config; not deployed. docs/eval: 57 situations with draft answers and a scoring script (93% against my drafts, zero unsafe; agreement with Daniel not measurable until he answers). Field checks pending (docs/later.md). Open questions in docs/questions.md. Next: Phase 5 (Remember) on branch phase-5.

- 2026-12-09: Phase 3 (Recognise) code complete on branch phase-3. YAMNet as a hand-built ONNX file (checked against Google's TensorFlow model to 1e-6) running in a worker through ONNX Runtime Web; 16 kHz resampling, log-mel front end, rhythm features; interim moment and instrument rules (packages/ml/src/interim.ts); moment tracker with first guess, confirmation and hysteresis; instrument tracker; moment-aware loudness ranges; Live screen with the Right now switch and instrument rows; training pipeline with Kaggle notebooks; labelling page in Developer mode. Field checks pending (docs/later.md). Open questions in docs/questions.md. Next: Phase 4 (Advise) on branch phase-4.

- 2026-12-09: Phase 2 (Room) code complete on branch phase-2. packages/mixers (schema, 8 profiles, knob positions, EQ band picking); packages/dsp room measurement (Farina sweep, deconvolution, Schroeder RT60, third-octave response, repeatability within 1 dB, processing test); packages/engine room findings and phone check; web Setup, Mixer and Soundcheck screens with IndexedDB storage and a worker for the analysis. Synthetic rooms measured within 10%. Field checks pending (docs/later.md). Open questions in docs/questions.md. Next: Phase 3 (Recognise) on branch phase-3.

- 2026-12-09: Phase 1 code is complete (all twelve tasks merged, PRs 14 to 24). Its field checks are pending and listed in docs/later.md under "Field checks pending": two recorded services with no false alarm, meters within 2 dB after calibration, induced ring on the S21 FE, audio thread budget. Starting Phase 2 (Room) on branch phase-2.

- 2026-12-09: Replay runs the full pipeline and checks no false ring and rings caught. Fixed a missed ring next to a held note. Real-service tuning still open.
- 2026-12-09: Live screen part 2: tone curve and low end rows. Target curve and thresholds are provisional until checked by ear.
- 2026-12-09: Live screen part 1: header, confidence, verdict, How loud, Feedback and Ears cards. Loudness words and dose limits not yet checked by ear.
- 2026-12-09: Calibration: per-phone offset from a Decibel X reading, stored in IndexedDB (migration 2). Not yet checked on the S21 FE.
- 2026-12-09: Phase 1 task 8: analysis pipeline in the engine, run by an AudioWorklet that posts frames ten times a second; speed test in Developer mode. Engine costs about 4% of real time on the build machine; real figure to be read on the S21 FE.
- 2026-12-09: Phase 1 task 4: low-end meter (sub level, sustained bass, kick count and punch) and sibilance-to-voice ratio in packages/dsp. Thresholds set on synthetic signals.
- 2026-12-09: Phase 1 task 3: Leq meter over 1, 10 and 60 minutes with A, C or no weighting, fixed memory.
- 2026-12-09: Recordings go to a private R2 bucket (eti-recordings) and are read for replay through a read-only Worker (workers/recordings) and a fetch command in tools/replay. Setup steps in docs/recordings.md. Not deployed yet; needs Daniel to create the bucket, deploy the Worker and set READ_TOKEN.
- 2026-12-09: Numbers card shows a chevron and Tap to show or hide, and no longer looks empty when closed.
- 2026-12-09: Recorder now sits behind Developer mode (off by default, 7 taps on the version in About). Plan notes that recording is a development and opt-in programme tool only.
- 2026-12-09: Phase 1 in progress. Merged: bands (1), weighting and loudness (2), feedback peaks (5), tracker and detector (6), listen guard (7), session recorder (9). Left: Leq (3), low end and sibilance (4), AudioWorklet (8), calibration, Live screen (10, 11), replay regression (12). Feedback and guard thresholds were tuned on synthetic signals and still need real services.
- 2026-12-09: Phase 1 task 7: listen guard in packages/engine (clipping, silence, handling, covered mic) giving a confidence value; low-pass and high-pass sections in dsp. Next: session recorder (task 9).
- 2026-12-09: Phase 1 task 6: feedback tracker (persistence, growth, ringing latch) and full detector chain in packages/dsp; harmonic ratio now sees fundamentals under a partial. Ring caught in 0.5 to 0.7 s at 15 to 60 dB/s on synthetic signals. Next: listen guard (task 7).
- 2026-12-09: Phase 1 task 5: feedback peak picking with peak-to-average, peak-to-neighbour and peak-to-harmonic ratios. Next: persistence and growth (task 6).
- 2026-12-09: Phase 1 task 2: A, C and K weighting and momentary and short-term loudness in packages/dsp. Next: feedback tracker part 1.
- 2026-12-09: Phase 1 task 1: FFT, Parseval-scaled spectrum, 1/3 and 1/6-octave bands and a streaming band analyser in packages/dsp. Next: A, C and K weighting with loudness.
- 2026-12-09: Phase 0 done. Exit check passed on Daniel's Galaxy S21 FE in Chrome:
  mic live, 48000 Hz, 1 channel, echo cancellation, noise suppression and auto gain
  all report Off. CI is green and the replay tool runs on a test WAV. Next: Phase 1
  (Hear).
- 2026-12-09: wrangler.jsonc (name eti, static assets from apps/web/dist, single-page
  app fallback, empty previews block). Validated with a wrangler dry run. Phase 0
  build is complete; remaining exit criteria need Daniel: connect the repo in the
  Cloudflare dashboard after the first PR merges, then open the preview on a phone.
- 2026-12-09: Web shell in apps/web: Svelte 5 + Vite PWA (manifest, icons, offline
  service worker), design tokens, self-hosted Familjen Grotesk, one screen with Start
  listening that requests mic with all processing off and shows what the browser
  applied. Checked in headless Chromium with a fake mic. Not yet checked on a real
  phone. Next: wrangler.jsonc.
- 2026-12-09: Replay tool in tools/replay (WAV reader, block streaming, CLI) over a
  placeholder engine in packages/engine. A 4 s test file replays at about 800x real
  time. Next: web shell with the mic screen.
- 2026-12-09: DSP test signal generators in packages/dsp (sine, pink noise, impulse
  with known RT60, feedback tone with known growth), each tested against known
  answers. Next: replay script.
- 2026-12-09: Phase 0 started early. Monorepo skeleton, shared strict tsconfig, lint,
  Vitest stubs in every package, CI workflow and ADR 0001 (stack). Next: DSP test
  signal generators.
- 2026-12-09: Repository created. Plan, problem bank design, phase prompts and
  repo instructions added. Next: Phase 0 (Foundations).
