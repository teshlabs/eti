# Etí

Live mix assistant by Tesh Labs. A phone listens to the room from where the
congregation sits and tells a volunteer exactly what to change on their mixer,
one step at a time, then checks it worked.

Read docs/plan.md before any work. It is the source of truth for scope,
architecture, phases and exit criteria. docs/problem-bank.md describes the
knowledge bank. docs/design-v5.md and docs/design/v5/ hold the design and its contact sheets.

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
- UI follows Etí design v5 in docs/design-v5.md, direction Cue card from round 5: two themes
  (Dark default, Light), warm ink, amber only for the one thing to do now, the whole page red only
  while feedback rings, a drawing of each move with its signed amount, Bricolage Grotesque for words
  and Geist Mono for readings, 8 px grid, plain words, 44 px touch targets, 4.5:1 contrast. The
  rendered fixtures at /fixtures/fixtures.html on each branch preview are the reference pictures; the
  component library is apps/web/src/ui. Light is the default theme since 18 December 2026 (PR #65);
  Dark and Match the phone are still offered in Settings.
- Performance budgets in docs/plan.md section 11 are tests, not wishes.
- Commits are authored as Daniel Omotesho
  <250134637+danielomoteshohacks@users.noreply.github.com>, with plain
  descriptive messages.
- When unsure about audio behaviour, ask Daniel; he mixes live every Sunday
  and his ears are the reference.
