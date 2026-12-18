<div align="center">

<a href="https://eti.teshlabs.workers.dev"><img src="docs/readme/banner.webp" alt="Etí by Tesh Labs: listens to the room from the seats and tells the volunteer what to change. A phone shows the instruction Bring the keyboard down a little, channel 7, minus 3 dB, and a feedback warning at 2.5 kHz." width="100%"></a>

<br>

[![Open the app](https://img.shields.io/badge/Open_the_app-eti.teshlabs.workers.dev-ffb23e?style=for-the-badge&labelColor=0f0f0e)](https://eti.teshlabs.workers.dev)
[![Android](https://img.shields.io/badge/Android-install_once%2C_updates_itself-72d49c?style=for-the-badge&labelColor=0f0f0e&logo=android&logoColor=white)](https://eti.teshlabs.workers.dev/install.html)

[![CI](https://img.shields.io/github/actions/workflow/status/teshlabs/eti/ci.yml?branch=main&style=flat-square&label=checks&labelColor=0f0f0e)](https://github.com/teshlabs/eti/actions/workflows/ci.yml)
[![Android build](https://img.shields.io/github/actions/workflow/status/teshlabs/eti/android.yml?branch=main&style=flat-square&label=android%20%2B%20self-update&labelColor=0f0f0e)](https://github.com/teshlabs/eti/actions/workflows/android.yml)
![Tests](https://img.shields.io/badge/tests-1%2C679_passing-72d49c?style=flat-square&labelColor=0f0f0e)
![Unsafe advice](https://img.shields.io/badge/unsafe_advice-0_of_57-72d49c?style=flat-square&labelColor=0f0f0e)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-ffb23e?style=flat-square&labelColor=0f0f0e&logo=typescript&logoColor=white)
![Svelte](https://img.shields.io/badge/Svelte-5-ffb23e?style=flat-square&labelColor=0f0f0e&logo=svelte&logoColor=white)
![Audio](https://img.shields.io/badge/audio-never_leaves_the_phone-b1a99c?style=flat-square&labelColor=0f0f0e)

**[Open the app](https://eti.teshlabs.workers.dev)** &nbsp;·&nbsp; [What it does](#what-it-does) &nbsp;·&nbsp; [How it works](#how-it-works) &nbsp;·&nbsp; [The science](#the-science) &nbsp;·&nbsp; [Measured](#measured) &nbsp;·&nbsp; [Where things stand](#where-things-stand) &nbsp;·&nbsp; [Code](#code-structure) &nbsp;·&nbsp; [Run it](#run-it-locally)

</div>

<br>

Most churches and event halls run sound with a volunteer, not an engineer. They can hear that something is wrong, but not what it is, which channel it is on or which knob fixes it. The desk shows them signals; the congregation hears the room.

**Etí listens where the congregation sits.** A phone in the seats hears the service, finds the one thing most worth changing, and tells the person at the mixer exactly what to do, on their own mixer, in plain words. Then it listens again and says whether it helped.

Etí is Yoruba for *ear*. It is built by [Tesh Labs](https://github.com/teshlabs) and is now **in testing** with working sound engineers.

> [!TIP]
> Open [eti.teshlabs.workers.dev](https://eti.teshlabs.workers.dev) on a phone and allow the microphone. On Android, the [install page](https://eti.teshlabs.workers.dev/install.html) gives you the app. You install it once, and every later change arrives by itself within minutes of release.

<br>

## What it does

<p align="center"><img src="docs/readme/screens.webp" alt="Five screens of Etí in the Light theme: the room check, a fix card that says bring the keyboard down a little on channel 7, a red feedback screen at 2.5 kHz, a That helped confirmation, and the service report" width="100%"></p>

<table>
<tr>
<td width="50%" valign="top">

### Before the service

- **Set up the church once:** the mixer (30 profiles across Behringer, Midas, Allen & Heath, Yamaha, Soundcraft, Mackie and PreSonus, plus generic analog and digital), which channel is which, and how the subs are fed.
- **Check the room:** the phone is checked first, then a rising tone through the speakers measures how the hall rings, in three passes.
- **Teach Etí your band** (optional): each part plays alone for a few seconds, so Etí can later tell which one is too loud.

</td>
<td width="50%" valign="top">

### During the service

- **One instruction at a time,** ranked so feedback always comes first, then distortion, then ear safety, then everything else by how bad, how sure and how fixable it is.
- **Named for this desk:** *Channel 7, Keyboard. The fader, about two finger-widths.* An analog Xenyx and a digital XR18 get different words.
- **Checked afterwards:** after 6 seconds (8 for faders and bigger moves) Etí says *That helped* or offers the next step.
- **A report after,** with what to try next Sunday.

</td>
</tr>
</table>

Everything stays on the phone. No sound is recorded or sent anywhere, there is no cable to the desk, and it keeps working when the hall's internet does not.

<br>

## How it works

<p align="center"><img src="docs/readme/loop.webp" alt="The Etí loop: Listen, Measure, Recognise, Moment, Decide, Tell, Check, with a dashed line from Check back to Decide labelled not yet, try again" width="100%"></p>

The microphone is read at 48 kHz with the phone's own voice processing switched off, so the level is the room's level and not a phone call's. Every 100 ms the engine turns the sound into readings, the readings into situations, and the situations into at most one instruction.

1. **Listen.** The phone sits where people sit, about two thirds of the way back, because what the desk sends and what the room delivers are two different things.
2. **Measure.** Level, tone against a target curve, low-end build-up, feedback risk, speech clarity and band balance, all by signal processing with known right answers.
3. **Recognise.** A small on-device model hears which instruments are playing, so advice can name the keyboard instead of "something".
4. **Moment.** Praise, worship, speaking and prayer want different targets, and Etí picks up which one it is from what it hears.
5. **Decide.** A reviewed, versioned bank of 50 real sound problems, written as YAML in `packages/knowledge`, says what each problem looks like and how to fix it. A problem has to last before it is raised (2 s for distortion, 8 s for balance and low end), so a drum fill never starts a fix. Feedback is never held back.
6. **Tell.** The fix is worded for this church's mixer profile: its channel, its knob, its EQ bands.
7. **Check.** Etí listens again. If the room did not change, it says so and offers the next step.

<br>

## The science

Every measurement in `packages/dsp` is a pure function with no browser code, tested against synthetic signals whose right answer is known in advance.

### Level and loudness

Level is A- and C-weighted per IEC 61672 and averaged as an equivalent continuous level over 1, 10 and 60 minutes, the way a calibrated sound level meter does:

```math
L_{Aeq,T} = 10\log_{10}\left(\frac{1}{T}\int_0^T \frac{p_A^2(t)}{p_0^2}\,dt\right)
```

Short-term loudness uses the K-weighting of ITU-R BS.1770 (a head shelf, then a high-pass), with coefficients computed for any sample rate that equal the published table at 48 kHz. The gap between the C- and A-weighted levels is shown as *bass weight*, a quick read on how much of the sound is low end.

### Feedback

One spectrum frame cannot tell a ring from a held note. Etí uses an 8192-point FFT (5.9 Hz bins at 48 kHz) with a new frame every 20 ms, and judges each candidate tone by three ratios from van Waterschoot and Moonen's review of feedback control:

| Ratio | What it asks | Why it separates feedback |
| --- | --- | --- |
| Peak to average | Does the tone stand above the whole spectrum? | A ring dominates. |
| Peak to neighbour | Is it one narrow line? | A sung note has a wider skirt. |
| Peak to harmonic | Are there overtones, or a fundamental under it? | Feedback is a pure line; an instrument has partials at $f/2$, $f/3$ and above. |

A tone that qualifies must then stay at the same frequency and **grow along a straight line in dB**, because a loop gain above one makes each trip round the loop louder:

```math
L(t) \approx L_0 + g\,t, \qquad g > 0 \ \text{dB/s}
```

That is why Etí can say *Ringing, +12 dB a second* while the ring is still building, and why a steady whistle that never grows is watched but never alarmed on.

### The room

The room check plays an exponential sine sweep (Farina's method). Deconvolving the recording with the sweep's inverse, which falls 6 dB per octave, gives the room's impulse response, with the speakers' distortion pushed in front of it where it is cut away. The reverberation time comes from Schroeder backward integration,

```math
E(t) = \int_t^{\infty} h^2(\tau)\,d\tau,
```

with the slope fitted from -5 to -25 dB (T20) or -5 to -15 dB (T10) and extended to 60 dB.

### Can people hear the words?

During speaking, Etí estimates the speech transmission index by the modulation transfer function of IEC 60268-16, in its simplified form: seven octave bands from 125 Hz to 8 kHz, fourteen modulation frequencies from 0.63 to 12.5 Hz, and male speech weights. For an octave with reverberation time $T$ and speech-to-noise ratio $\mathrm{SNR}$, the modulation that survives at modulation frequency $F$ is

```math
m(F) = \frac{1}{\sqrt{1+\left(\frac{2\pi F T}{13.8}\right)^2}} \cdot \frac{1}{1+10^{-\mathrm{SNR}/10}}
```

Each $m$ becomes an apparent signal-to-noise ratio $10\log_{10}\frac{m}{1-m}$, limited to 15 dB either way, then a transmission index $(\mathrm{SNR}_{app}+15)/30$, averaged and weighted across bands. The tests check it against hand calculation: 1 in a dead room, exactly 0.5 at 0 dB noise, 1 at 15 dB. The word on screen (*Clear*, *Mostly clear*, *Hard to follow*) comes with the cause: the room echoes, the band is too loud under the voice, or the room is noisy.

### Band balance from one phone

From a single microphone, Etí estimates how loud each part of the band is against the voice. The live third-octave spectrum $V$ is explained as a non-negative sum of spectral shapes $W$ learned when the band was taught, and the weights $H$ are found by multiplicative updates on the Kullback-Leibler divergence:

```math
H \leftarrow H \odot \frac{W^{\top}\!\left(V \oslash WH\right)}{W^{\top}\mathbf{1}}
```

Each part is taught as several shapes (a voice has vowels, a keyboard has registers), and the quiet room gets shapes of its own so hiss is never mistaken for an instrument. Since December 2026 the fit runs on every 0.1 s frame and each part's power is added over 5 s, which cut the error on real recordings (below). Balance advice stays off by default until it has been checked against a real band.

### Hearing the instruments

The recognition model is [EfficientAT](https://github.com/fschmid56/EfficientAT) mn10 (MIT licence, 4.88 M parameters) with a small head trained for church instruments, running in ONNX Runtime Web on the phone. YAMNet is kept for the moments and as a fallback. Shipped weights are trained only on audio whose licence allows it (CC0 and CC BY, never YouTube); non-commercial sets are used only for testing. The audio is rendered into **88.6 hours** of church songs through simulated PA systems, rooms, a phone microphone and a congregation, and each sample library goes to one split only, so nothing is both trained and tested on. Every source and licence is recorded in `docs/data-sources.md`.

<br>

## Measured

Everything here is the output of a run in this repository, with the command or document that produced it.

<p align="center"><img src="docs/readme/balance.webp" alt="Band balance error before and after the frame-by-frame fit. Median error: keys 4.3 to 2.8 dB, bass 2.5 to 1.8 dB, drums 2.2 to 2.0 dB. 90 percent of readings within: keys 24.5 to 12.6 dB, bass 14.9 to 7.2 dB, drums 27.1 to 7.4 dB" width="100%"></p>

| What | Result | How |
| --- | --- | --- |
| Advice on written situations | 57 situations, 0 unsafe recommendations, 100% agreement with the draft answers and with the 4 Daniel has answered so far | `npm run eval`, `docs/eval/situations.json` |
| Tests | 1,679 passing across 9 workspaces: dsp 246, engine 261, knowledge 141, mixers 50, ml 142, web 711, accounts 22, brain 34, replay 72 | `npm test` |
| Instrument recognition | 9 instruments named at 80% precision or better on a 13.2-hour held-out test split: kick, snare, hi-hat, kit, double bass, harmonica, maracas, shekere, speech | `docs/church-bench-results.md` |
| Band balance | Median error keys 2.8 dB, bass 1.8 dB, drums 2.0 dB, on real solo recordings mixed at known gains in a simulated hall | `tools/replay` balance-eval, `docs/progress.md` |
| Self-update | On every merge to main, an Android emulator installs the app, which must switch itself to the newly deployed version and boot it | `.github/workflows/android.yml` |
| Speed | The engine must run far faster than real time, and the scripts for the first screen must stay under 200 KB gzipped; both fail CI when broken | `packages/engine`, `apps/web/scripts/budgets.ts` |

<br>

## Where things stand

| Area | Status |
| --- | --- |
| Measuring (level, feedback, low end, room, clarity) | **Solid.** Tested against synthetic signals with known answers and replayed over recorded services. |
| Advice and the fix loop | **Solid** on the 57 written situations. Most answers are still drafts waiting for Daniel's review. |
| Mixer wording | **Solid** for 30 profiles. Other desks get a generic profile set by four questions. |
| Instrument recognition | **Partial.** 9 instruments are reliable enough to act on. Horns, most strings and the talking drum are not yet. |
| Band balance | **Measured, not yet proven in a room.** Off by default. |
| Accounts and sync across phones | **Built and tested** (22 server tests). The app uses a local account until the server is switched on (`docs/accounts-server.md`). |
| A real phone in a real church | **Not measured yet.** This is what the testing phase is for. |

The dated build log is `docs/progress.md`, and what is deliberately left for later is in `docs/later.md`.

<br>

## Code structure

A TypeScript monorepo in strict mode, with a Python training pipeline beside it.

```
packages/
  dsp/          signal processing: FFT, weighting, Leq, loudness, feedback, room, clarity, balance.
                Pure functions with no browser code, so they run in tests, replay and the app.
  engine/       readings to situations to one decision: moments, persistence, ranking, fix checks, reports
  knowledge/    the problem bank as reviewed YAML, and the sentence builder for each mixer
  mixers/       30 mixer profiles (JSON, with a schema): channels, EQ bands, words
  ml/           the instrument contract, audio front end and recognition heads
apps/
  web/          the app: Svelte 5 and Vite, installable as a web app; the UI kit is in src/ui
  android/      a thin Capacitor shell for the background microphone; the code inside it
                updates itself from the web build, so a release needs no store
workers/
  brain/        optional explanations, grounded in the problem bank; advice never waits on it
  accounts/     accounts, venues and settings on Cloudflare D1
  recordings/   read-only access to multitrack recordings used for testing
tools/replay/   runs the engine over recorded services and situations in seconds
training/       data rendering, training and the Church Bench evaluation (Python)
docs/           the plan, problem bank, design, decisions and progress log
```

<br>

## Run it locally

Node 22 or newer.

```bash
npm install
npm run check                 # lint, typecheck, every test and every build
npm run eval                  # score the engine on the 57 situations
npm run dev -w @eti/web       # the app on a local server
```

The Android shell is built in CI (`.github/workflows/android.yml`), which also proves that an installed app updates itself.

<br>

## Design

Two themes from one set of tokens, Light by default and Dark. Words are set in Bricolage Grotesque and readings in Geist Mono, both under the SIL Open Font License. One orange means only *act on this*. Touch targets are at least 44 px and text meets 4.5:1 contrast. The design notes are in `docs/design-v5.md`; the screens above are rendered from the app's own fixtures.

## Licence

Proprietary. © Tesh Labs. Not for redistribution.

<br>

<div align="center"><sub>Etí by <a href="https://github.com/teshlabs">Tesh Labs</a>, Lagos</sub></div>
