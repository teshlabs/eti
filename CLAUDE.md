# Etí

Live mix assistant by Tesh Labs. A phone listens to the room from where the
congregation sits and tells a volunteer exactly what to change on their mixer,
one step at a time, then checks it worked.

Read docs/plan.md before any work. It is the source of truth for scope,
architecture, phases and exit criteria. docs/problem-bank.md describes the
knowledge bank. docs/design-v2.md and docs/design/v2/ hold the approved screens.

## Rules
- Work only on the current phase in docs/plan.md. If something belongs to a
  later phase, write it in docs/later.md instead of building it.
- Small pull requests, one idea each, with a plain description of what changed
  and why. Main is always releasable.
- TypeScript strict. No `any` in packages/dsp, packages/engine or
  packages/knowledge.
- packages/dsp and packages/engine must not import browser or UI code, so they
  run in tests, the replay tool and the Android app.
- Every DSP function gets unit tests against synthetic signals with known
  answers. Every bug fix gets a test that would have caught it.
- Inline comments explain why, not what.
- No emojis anywhere: code, comments, commits, PRs, UI.
- No secrets in the repo or the app. Keys live in Cloudflare Worker secrets.
- Audio never leaves the device in the shipping app.
- UI follows Etí design v3 in docs/design-v3.md; screens not yet redrawn keep the approved
  design v2 pictures in docs/design/v2 (four themes,
  Graphite and bone default, Inter, quiet glass, plain words, 44 px touch
  targets, 4.5:1 contrast). Its reference pictures are the truth.
- Performance budgets in docs/plan.md section 11 are tests, not wishes.
- Commits are authored as Daniel Omotesho
  <250134637+danielomoteshohacks@users.noreply.github.com>, with plain
  descriptive messages.
- When unsure about audio behaviour, ask Daniel; he mixes live every Sunday
  and his ears are the reference.
