# Master prompt: Etí, the product

Etí is a live mixing assistant. A phone sits where the congregation sits and
listens to what the room actually hears: the speakers, plus everything the
room does to them. It works out what is playing and what is wrong, tells the
volunteer the one thing to change on the mixer in plain words, before a
problem like feedback or ringing hurts, then checks the change worked. It
assists; it never takes over. Churches first, then event halls and studios.

This master prompt runs as two Claude Code sessions at the same time. They
touch different code, so they never collide.

## Session A: the product (design, accounts, every screen)

Carry out docs/prompt-product-redesign.md in full. It owns apps/web's
screens, components, styles, accounts, venues, setups and flows. It must not
change packages/dsp, packages/engine, packages/knowledge, packages/mixers,
packages/ml, training/ or the listening pipeline files listed in it.

## Session B: hearing every instrument

Carry out docs/prompt-instrument-recognition.md in full. It owns packages/ml,
the engine's instrument tracker, new signal features in packages/dsp, and
training/. It must not change screens, apart from what the instrument list
itself feeds.

## The contract between them

- packages/ml exports the church instrument hierarchy (family, instrument,
  part) and, for each frame, what is playing, at what depth, with what
  confidence, or "not sure". Session B defines it first, in its first commit,
  with types and a fixture, before anything else.
- Session A builds Live and every instrument display against that contract
  and those fixtures, never against a hard-coded list. Until B's first commit
  lands, A builds against today's list through a small adapter, so neither
  waits on the other.
- Whichever session merges second rebases and re-runs every test.

## Rules for both

- Every function that works today keeps working. Existing tests keep
  passing, apart from layout tests that Session A deliberately replaces.
- Web first. No change under apps/android this round; anything native goes
  into docs/native-batch.md for the single reinstall.
- One idea per commit, a pull request opened early, Cloudflare preview link
  at the top, Daniel merges.
- No emojis, no secrets, audio never leaves the device, honest numbers only.
