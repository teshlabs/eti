# Master prompt: Etí, the product

Etí is a live mixing assistant. A phone sits where the congregation sits and
listens to what the room actually hears: the speakers, plus everything the
room does to them. It works out what is playing and what is wrong, tells the
volunteer the one thing to change on the mixer in plain words, before a
problem like feedback or ringing hurts, then checks the change worked. It
assists; it never takes over. Churches first, then event halls and studios.

This is the only prompt to paste. One Claude Code session carries out
everything below, in this order, without stopping to ask between parts, until
all of it is done. The two documents it points to are part of this prompt;
read them in full and treat every line in them as an instruction.

## Order of work

1. **The instrument contract.** From docs/prompt-instrument-recognition.md,
   do section 1 only: define the church instrument hierarchy (family,
   instrument, part) in packages/ml, and what is reported for each frame
   (what is playing, at what depth, with what confidence, or "not sure"),
   with types, a fixture and tests. Keep today's recogniser working behind
   it. Everything after this builds on it.
2. **The product.** Carry out docs/prompt-product-redesign.md in full: the
   redesign of every screen, accounts, venues and setups, sign-in, and the
   proof that it works every time. Build every instrument display against
   the contract from step 1, never a fixed list.
3. **Hearing every instrument.** Carry out the rest of
   docs/prompt-instrument-recognition.md (sections 2 to 8): measure, the
   synthetic church, the fixes, the trained head, signal physics and
   line-check fingerprints, depth that follows the evidence, and the honest
   accuracy figure.
4. **Report back** once, at the end, with everything both documents ask for.

If something blocks one part (a host to allow, a key to create), say exactly
what Daniel must do, then carry on with the rest rather than stopping.

## Rules for all of it

- Every function that works today keeps working. Existing tests keep
  passing, apart from layout tests that the redesign deliberately replaces.
- Web first. No change under apps/android this round; anything native goes
  into docs/native-batch.md for the single reinstall.
- One idea per commit, a pull request opened early, Cloudflare preview link
  at the top, Daniel merges.
- No emojis, no secrets, audio never leaves the device, honest numbers only.
