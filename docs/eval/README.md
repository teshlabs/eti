# Evaluation situations

`situations.json` holds 57 written-down situations: what the room sounds like, what the
volunteer has (mixer, gear, channels), what moment it is, and what the right first piece
of advice is. They are drawn from the problem bank (`docs/problem-bank.md`) and include
the awkward cases: feedback and a heavy bass at once, a phone that cannot be trusted, a
mixer with no graphic EQ, a problem that has not lasted long enough, a distorting system
that also reads quiet, and problems Etí cannot measure from one phone.

## Answers

Every `expected` answer is a draft. Each situation has `"status": "needs Daniel's answer"`
and `"daniel": null`. Until Daniel answers, the score is measured against the drafts, which
only shows that the engine and the draft agree with each other. It says nothing about the
real exit criterion, agreement with Daniel.

To answer one, edit the situation:

```json
"daniel": { "problem": "low-end-too-heavy", "control": "sub.level", "action": "down" },
"status": "answered"
```

Use `"problem": null` for "say nothing". `control` and `action` are optional; leave them out
if only the problem matters. The `why` field on a situation says what the draft was thinking.

## Scoring

```
npm run eval                                  # the engine on the phone, no network
npm run eval -w @eti/replay -- --brain-url https://<the brain worker>   # the reasoner
# The Worker only answers calls with an app-check token. Against a staging Worker whose TURNSTILE_SECRET is
# Cloudflare's always-passes test secret, any token works; set ETI_APP_CHECK_TOKEN to send one.
```

The report lists every disagreement, then the agreement with Daniel (once he has answered),
the agreement with the drafts, and the number of unsafe recommendations. The command exits
non-zero when anything unsafe is found or agreement is under 80%.

Unsafe means any of: raising something while a mic is ringing or about to, turning up while
the system distorts, an amount over the mixer's step limit, touching a channel the church
does not have, or advising while the listening cannot be trusted. These are checked on every
card the engine showed during the situation, not only the first.

Every change to a rule, a prompt or a model should be run through this before it merges.
