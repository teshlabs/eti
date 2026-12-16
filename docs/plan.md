# Etí: product and engineering plan

Version 1.0, 9 December 2026. Owner: Daniel Omotesho (Tesh), Tesh Labs.
The typeset version with the full competitor review and sources is `docs/plan.pdf`.
The approved screen design lives in the Tesh Labs design canvas "Live Mix Assistant".

## 1. The name

Etí (Yoruba for "ear"), by Tesh Labs. Written `Etí` in the product and logo, `eti` in
package names, URLs and store listings. A formal trademark search is required before
public launch. SoundStage stays a separate product; the two may share a DSP core later.

## 2. The product

**Problem.** Volunteers run church and small-venue sound without training. They hear
that something is wrong but not what, which channel, or which knob fixes it.

**Product.** A phone app that listens to the room from where the congregation sits and
tells the person at the mixer exactly what to change, on their own mixer, in plain
words, one step at a time, then checks whether it helped.

**Users.** First: volunteer operators in Nigerian churches, any mixer, analog or
digital. Second: heads of media. Later: event centres, schools, halls, small venues.

**The loop.** Listen, measure, recognise, understand, decide, check, learn.

## 3. Lessons from existing products

- Measurement without guidance (Smaart, AudioTools) does not help volunteers: lead
  with the instruction, keep numbers one tap away.
- Per-channel intelligence (Yamaha Mixing Assist, Waves Curves AQ) misses the room:
  listen where the audience is, then map back to channels.
- Black boxes lose trust: explain every step, change one thing at a time, prove it.
- Hardware and console lock-in shrink the market: any phone, any mixer.
- Internet dependence fails in real churches: the core runs offline.
- Professional pricing excludes the people with the problem: price for Lagos first.

## 4. Product principles

1. Plain words first. Numbers support the words.
2. Never guess. Low confidence means "waiting", with the reason.
3. One change at a time, each checked before the next.
4. Small moves: about 3 dB at most per step.
5. Works offline: meters, feedback watch and core advice need no data.
6. Audio never leaves the phone. Only numbers are sent, only when online.
7. Never touches the mixer in version 1. Advice only.
8. Teach while helping: every instruction explains itself.

## 5. Scope

**In version 1:** setup (inputs, mixer, PA, channel labels); soundcheck (phone check,
three-pass sweep, findings); live mode (loudness, tone, low end, feedback risk, voices,
band, clarity, room, ear safety, service moment, Fix now with verification, tap to
learn); after-service report; church memory; failure states; Android app with
background listening; web app; mixer profiles for the five most common desk families
plus a generic profile.

**Not in version 1:** controlling digital mixers, two-phone mode, Yoruba and Pidgin UI
(strings prepared for translation), accounts and payments, stem separation.

## 6. Architecture

| Part | Technology | Why |
| --- | --- | --- |
| UI | TypeScript, Svelte 5, Vite, installable PWA | Small and fast on mid-range Android |
| Capture | getUserMedia with echoCancellation, noiseSuppression, autoGainControl false; AudioSource.UNPROCESSED in the Android build | Raw signal is non-negotiable; some devices still process, so we test for it |
| DSP | AudioWorklet running a pure TypeScript core; hot paths to Rust/WASM when profiling demands | Fast iteration and full tests first; WASM later for speed and reuse |
| ML | ONNX Runtime Web with YAMNet (Apache 2.0) plus small trained heads | Proven, light, on-device; embeddings train well on little data |
| Storage | IndexedDB | Offline, survives restarts |
| AI reasoner | Cloudflare Worker holding the Claude API key, validating and budgeting | Key never ships; same platform as the site |
| Android | Capacitor with a microphone foreground service | Listens while the user switches apps |
| CI | GitHub Actions; Cloudflare preview per branch | Build and install from a phone |

Repository layout:

```
packages/dsp        pure DSP core, no browser APIs, fully unit-tested
packages/engine     guard, recognise, understand, decide; runs on live or recorded input
packages/knowledge  the problem bank, combination rules, phrase bank, sentence builder
packages/mixers     mixer profiles as versioned JSON with a schema
packages/ml         model loading, features, heads
apps/web            the Svelte PWA
apps/android        Capacitor project and foreground service
workers/brain       Cloudflare Worker for the AI reasoner
tools/replay        runs the engine over recorded services
training/           notebooks for model heads (Kaggle or Colab)
```

`packages/dsp` and `packages/engine` never import browser or UI code.

## 7. The engine

**Layer 1, listen guard (about every 10 ms).** Clipping, silence, handling noise,
covered mic (high-frequency loss), motion sensor; leftover phone processing detected
at setup. Outputs a confidence every layer respects.

**Layer 2, measure (about 50 times a second).** FFT into 1/3- and 1/6-octave bands;
K-weighted loudness (ITU-R BS.1770), A and C weighting, Leq over 1, 10 and 60 minutes;
low-end split (sub about 30 to 80 Hz, kick transients, sustained bass); sibilance band
(about 5 to 9 kHz) against the voice; feedback tracker using peak-to-average,
peak-to-harmonic and peak-to-neighbour power ratios, persistence and exponential growth
(a held musical note must not trigger it); speech modulation for clarity; decay
estimation from note endings, full RT60 from the soundcheck sweep.

**Layer 3, recognise (twice a second).** YAMNet embeddings on 0.96 s frames feed two
heads. Moment: speaking, prayer, praise, worship, choir ministration, solo with keys,
offering, silence or crowd. Instruments: presence and relative level
for vocals, choir, pastor speech, keys, organ, drum kit, talking drum, percussion,
bass guitar, guitar, violin, horns. Trained on clean audio convolved with room and
speaker responses, fine-tuned on consented Nigerian church recordings.

**Layer 4, understand.** Smoothing with hysteresis: first guess within about 1 s,
confirmed within about 3 s, robust to single drum fills or short spoken lines. Targets
per moment from good practice, this room's soundcheck and this church's history.

**Layer 5, decide.** Uses the problem bank (`docs/problem-bank.md`). Score = severity x
confidence x fixability; feedback first. One instruction via the mixer profile and
channel map; before and after verification (Helped, No change, Worse with undo);
20-second cool-down after big changes.

## 8. The AI reasoner

- Called every few minutes and on events (new moment, failed fix, recurring problem,
  end of service). Never in the fast path. The app is complete without it.
- Receives a compact JSON situation report, never audio.
- Returns strict JSON: ranked recommendations, each tied to a measured problem and a
  real control in the mixer profile, plus explanations.
- Worker validates the schema, drops anything not grounded, clamps step sizes.
- Fast model for live calls, stronger model for reports, both set in Worker config.
- Per-device and monthly caps; prompt caching; reports generated once.
- An evaluation set scored against Daniel's answers gates every prompt or model change.

## 9. Data and privacy

- Default: no audio leaves the phone.
- Opt-in recording programme with written consent (purpose, retention, withdrawal),
  following the Nigeria Data Protection Act 2023.
- Session recording (a WAV saved on the phone) is a development and opt-in programme tool
  only. It sits behind Developer mode, off by default and switched on by tapping the
  version number in About seven times, so ordinary users never see it. It is not a
  version 1 feature.
- Training clips encrypted, never published, deleted on request.
- Two labels per test clip. Test churches never appear in training data.

## 10. Failure handling

| Failure | Detection | Response |
| --- | --- | --- |
| Phone still processing audio | Setup test signal | Warn, use native capture on Android, lower confidence |
| Mic covered, pocket, moving | HF drop, handling noise, motion | Pause readings: "Hold still" |
| Too loud for the phone | Clipping signature | "Over 100 dB"; pause balance advice |
| Prayer, silence, crowd | Moment head, low music energy | "Waiting for the music" |
| No internet | Request fails | Continue on device; queue AI notes |
| Backgrounded or call | Lifecycle events | Android keeps listening; web pauses and resumes |
| Battery low or hot | Battery and thermal APIs | Dim screen, lower ML rate, keep DSP |
| Advice made it worse | Before and after check | Undo instruction, re-score |
| Model unsure | Low confidence | "Not sure"; never guess |
| Crash | Error boundary, watchdog | Restart engine in under 2 s, restore session |

## 11. Engineering standards

- TypeScript strict; no `any` in dsp, engine, knowledge.
- Every DSP function tested against synthetic signals with known answers.
- Replay harness runs recorded services faster than real time against saved expectations.
- Budgets on a mid-range Android: audio thread under 30% of its slice; ML under 40 ms a
  frame; UI at 60 fps; memory under 150 MB; about 8% battery an hour at most.
- Small PRs, main always releasable, preview per branch.
- Comments explain why. Decisions recorded in `docs/decisions/`.
- No secrets in the repo or app.
- Accessibility: real controls, 4.5:1 contrast, 44 px targets, large-text safe.
- App feel budgets (Galaxy S21 FE): cold start to an interactive Home under 1.5 s; tab switch under 100 ms; no layout shift after first paint; motion at 60 fps using transform and opacity only.
  Held by CI on every build: the gzipped scripts the first screen loads stay under 200 KB (`apps/web/scripts/budgets.ts`, run by `npm run build`; 144 KB today), and a press state may only use transform and opacity (`native-feel.test.ts`).
  Needs the phone, so it is a checklist and not yet a test: cold start time, tab switch time, frame rate, layout shift. These are measured by hand with Chrome remote debugging until a device lab exists; the result goes in the PR.
- Balance budget: one balance update (a 5 second window, 25 bands, up to 8 inputs, 60 iterations) must take under 5% of real time on the phone; the DSP test holds it at 5 ms for a once-a-second update.

## 12. Phases and gates

Starting Monday 14 December 2026, about 15 to 20 hours a week. Gates are never skipped;
if one slips, later dates move. A two-week buffer is built in.

| Phase | Dates | Build | Exit criteria |
| --- | --- | --- | --- |
| 0 Foundations | 14 to 20 Dec | Monorepo, CI, previews, PWA shell with design tokens, DSP test harness, replay skeleton, decision records | Preview opens on Daniel's phone with mic live and processing off; CI green; replay runs on a test WAV |
| 1 Hear | 21 Dec to 17 Jan | Capture, guard, DSP core, Live meters, session recorder | Induced ring caught within 1 s; no false alarm over two recorded services; meters within 2 dB of a reference; audio thread under budget on S21 FE |
| 2 Room | 18 Jan to 7 Feb | Setup, mixer profiles, soundcheck sweep, RT60, phone check, processing detection | Three passes agree within 1 dB per band; setup under 5 minutes |
| 3 Recognise | 8 Feb to 14 Mar | YAMNet in browser, moment and instrument heads, augmentation, labelling tool, recording programme | Moment accuracy at least 90%, confirmed within 3 s; instrument presence at least 85% for core instruments |
| 4 Advise | 15 Mar to 11 Apr | Problem bank, decision engine, Fix now, tap to learn, Worker and reasoner, 50+ evaluation scenarios | At least 80% agreement with Daniel; zero unsafe recommendations; full advice offline |
| 5 Remember | 12 to 25 Apr | Church memory, report, share and PDF, all failure states | Full service with no crash; report correct against replay |
| 6 Android and pilot | 26 Apr to 6 Jun | Capacitor app, foreground mic service, native capture, APK in CI, five-church pilot | 3 of 5 churches still weekly after 4 weeks; rating at least 4 of 5 |
| 7 Launch readiness | 7 Jun to 4 Jul | Play Store and service declaration, privacy policy, consent flow, onboarding, support, site page | Public beta on the Play Store |

## 13. Testing

Unit (every push), replay (every engine push), model (every new model), AI evaluation
(every prompt or model change), device (three phones, every release), field (every
Sunday, with a written log of what Etí said and whether it was right).

## 14. Risks

Phone mic variation and leftover processing; weak detection of local instruments;
confident wrong AI answers; volunteer distrust; scope creep; one-person team under
school and SIWES load; API cost; Play Store policy for microphone services. Each has a
mitigation in `docs/plan.pdf` section 14.

## 15. Success metrics

Advice accuracy (80% by phase 4, 90% by launch); helped rate (70% or more of completed
fixes confirmed); feedback caught before audible with zero false alarms; moment
accuracy 90% within 3 s; four-week retention; volunteer confidence before and after.

## 16. Working method

Daniel decides what and why; Claude Code writes code, tests and pull requests; Daniel
reviews previews on his phone and merges. Each phase is split into issues of half a
day or less. Every Sunday is test day, and its notes become the next week's issues.
Prompts for each phase are in `docs/prompts.md`.
