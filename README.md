# Etí

**A phone that listens to the room, and tells a volunteer exactly what to change on the mixer.**

Etí (Yoruba for *ear*) is a live-mix assistant by [Tesh Labs](https://github.com/teshlabs). A
phone sits where the congregation sits, listens the whole service, and tells the person at the
desk the one thing to change next, in plain words, then checks whether it helped. No training
needed, any mixer, analog or digital.

Status: **in testing.** The core loop works end to end and is being handed to real sound
engineers to try in real services. See [Where things stand](#where-things-stand) below for
exactly what is solid and what is still provisional.

```
  congregation seats                 the volunteer's hands
         |                                    ^
         v                                    |
   [ phone mic ] --listens--> [ Etí ] --tells--> [ one change, one step at a time ]
                                   |
                                   +--checks it worked, or says try again
```

---

## The problem

Most churches and small venues run sound with a volunteer, not an engineer. They can hear
that something is wrong — feedback building, the preacher's voice buried under the band,
a boomy low end — but not *what* it is, *which channel* it's on, or *which knob* fixes it.
Professional tools (Smaart, audio analysers, console "mixing assist" features) are built for
people who already know what they're looking at. Etí is built for the person who doesn't.

## How it works

Etí runs a loop, ten times a second, for the whole service:

```mermaid
flowchart LR
    A[Listen<br/>phone mic, room-placed] --> B[Measure<br/>loudness, spectrum, feedback risk]
    B --> C[Recognise<br/>what's playing: voice, drums,<br/>guitar, keys, horns...]
    C --> D[Understand<br/>what moment this is:<br/>singing, speaking, prayer]
    D --> E[Decide<br/>one problem, one fix,<br/>ranked by severity &amp; confidence]
    E --> F[Tell<br/>plain words, this mixer's<br/>own channel &amp; knob]
    F --> G[Check<br/>did the room actually change?]
    G -->|not yet| E
    G -->|yes| B
```

1. **Listen.** The phone's own mic, placed in the seats — not a tap off the desk — because
   what the desk sees and what the room hears are two different things.
2. **Measure.** Loudness (LAeq over 1/10/60 minutes, properly A/C-weighted), a third-octave
   spectrum against a target curve, low-end build-up, and feedback risk, all from signal
   processing with no machine learning involved — the same kind of math a measurement mic
   and an SPL app use, done continuously instead of as a snapshot.
3. **Recognise.** A small on-device model (built on [EfficientAT](https://github.com/fschmid56/EfficientAT)
   and Google's YAMNet) listens for which instruments are actually playing right now, so
   advice can be specific ("cut the keyboard", not "cut something").
4. **Understand the moment.** Singing, speaking, prayer and so on call for different targets —
   a sermon should be clear and present; worship can have more low end.
5. **Decide.** A hand-written, versioned knowledge bank of real sound problems (not an AI
   guessing) ranks what's wrong by how bad it is, how sure Etí is, and whether a volunteer can
   actually fix it — feedback always comes first.
6. **Tell.** One instruction at a time, in plain words, mapped to *that church's own mixer* —
   "Channel 7, Keyboard: EQ, low mid, around 300 Hz, a little" reads differently on an XR18
   than on a Yamaha TF, and Etí knows both.
7. **Check.** After a wait that matches how long a fix takes to be audible, Etí listens again
   and says whether it actually helped, so the volunteer never has to wonder.

No audio ever leaves the phone. There is no camera use, and no cloud processing of sound —
the entire loop above runs on-device, so it keeps working if the church's internet does not.

## What's in the repository

A TypeScript/Svelte monorepo, plus a Python training pipeline:

```
packages/
  dsp/         signal processing: FFT, loudness, feedback detection, spectral balance,
               speech clarity — pure functions, tested against synthetic signals with
               known answers, no UI or browser code so they run anywhere
  engine/      turns dsp's numbers into situations and decisions: moment tracking,
               the fix ranker, the service report
  knowledge/   the problem bank: every audio problem Etí knows, as reviewed YAML, plus
               the sentence builder that speaks in each mixer's own words
  mixers/      profiles for 30+ real mixers (Behringer, Midas, Allen & Heath, Yamaha...),
               each with its own channel layout, EQ bands and vocabulary
  ml/          the instrument contract and recognition models

apps/
  web/         the app itself: Svelte 5 + Vite, installs as a PWA
  android/     a thin Capacitor wrapper — only what needs native code (the background
               microphone service); everything else is the same web app and self-updates
               without a Play Store release

workers/
  brain/       the Cloudflare Worker that grounds AI-written explanations against the
               real problem bank (the advice itself never depends on this being up)
  accounts/    accounts, venues and setups on Cloudflare D1, so one login works on
               every phone (see docs/accounts-server.md)
  recordings/  read-only access to service recordings used for testing against a real
               multitrack desk recording

tools/replay/  runs the whole engine over a recorded service in seconds, so every
               change is checked against known-good behaviour before it ships
training/      the Python pipeline that builds and measures the recognition models
docs/          the plan, the knowledge bank, the design, and a running progress log —
               docs/history/ holds finished build instructions and superseded designs,
               kept for the record and out of the way
```

## The science behind it

- **Loudness** follows the same A/C-weighting and integration time (1, 10, 60 minutes) as a
  calibrated SPL meter, so the numbers mean what they say.
- **Feedback detection** picks peaks by how they stand out from their neighbours and from
  harmonics, then watches for sustained growth — not just "a loud frequency," which is why it
  catches a ring building for half a second rather than only a ring already screaming.
- **The spectral-balance tracker** uses supervised non-negative matrix factorisation against
  a per-venue template (a short "teach Etí your band" step), so it can say *which* instrument
  is dominating from one phone mic, something no single-channel meter can normally do.
- **Instrument recognition** is trained only on openly licensed audio (Versilian Community
  Sample Library, FreePats, NSynth, FSD50K, OpenMIC-2018, and similar — never scraped from
  YouTube), rendered into realistic church arrangements through simulated PA systems and real
  room responses, so Etí is tested against the kind of mix a church actually produces.
- **Every DSP function ships with a test against a synthetic signal with a known right answer**
  — the feedback detector is checked against a tone engineered to ring at a known rate, the
  room measurement against a known reverb time, and so on. See `docs/plan.md` for the full
  write-up, competitor review and sources (typeset version: `docs/plan.pdf`), and
  `docs/problem-bank.md` for how the knowledge bank itself is built and reviewed.

## Where things stand

Honestly, not just "it works":

| Area | Status |
|---|---|
| Core measuring (loudness, feedback, low end, room response) | Solid. Tested against synthetic signals with known answers; replayed against a recorded real service with no false alarms. |
| Advice and the fix loop (what to change, checking it helped) | Solid. 57 real situations scored against reviewed answers; the ranking agrees 96% of the time, zero unsafe suggestions. |
| Mixer-specific wording | Solid for 30+ profiles across the common digital and analog desks; the rarer ones default to a generic 4-question profile. |
| Instrument recognition | Real, but partial: 9 instruments (drum kit, kick, snare, hi-hat, bass, harmonica, maracas, shekere, speech) are verified at 80%+ precision on an 88-hour synthetic church bench. Others — including horns, most strings and the talking drum — are not yet reliable enough to act on. |
| Spectral-balance ("is the keyboard too loud") | Built and measured on synthetic mixes, kept behind a developer switch — not yet proven in a real room with a real band. |
| Accounts, cross-device sync, Google sign-in | Built and tested (22 server tests), not yet turned on in production — a short, one-time step for Daniel (`docs/accounts-server.md`). |
| On a real phone, in a real church | Not yet measured. This is exactly what the testing phase is for. |

See `docs/progress.md` for the full, dated build log, and `docs/later.md` for what's
deliberately deferred.

## Running it

```
npm install
npm run check        # lint, typecheck, tests and build across every package
npm run eval         # replay the engine over recorded situations and score it
```

The web app lives in `apps/web`; `npm run dev -w @eti/web` serves it locally. The Android
shell in `apps/android` is a thin Capacitor wrapper — see its own README for building it.

## License

Proprietary. © Tesh Labs. Not for redistribution.
