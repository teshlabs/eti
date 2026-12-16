# Accounts, profiles and venues

Status: proposal for Daniel to approve before sign-in and sync are built (Part D, PRs 2 to 4).

Two rules hold throughout. Audio never leaves the device: accounts sync settings, never sound.
And Etí works fully offline and signed out, exactly as it does today.

## What syncs, what never does

Syncs, per saved setup (the `Setup` record in apps/web/src/lib/setups.ts): id, name, venue type,
main-speakers word, created and updated times, `configured`, inputs (`InputsRecord`), mixer profile
(`MixerRecord`), calibration offset, balance targets, and the room summary (`RoomRecord`, which is
derived numbers: a summary spectrum and a silence level, no samples). Plus preferences: theme,
"show numbers", balance advice on or off, and which setup is current.

Never syncs: microphone audio, recordings (Recordings screen), labelled clips, usage logs, service
reports, the developer-mode flag, and anything under the recordings worker. The sync payload is
schema-checked on the server: a field not on the list is rejected, so audio cannot slip in by
accident.

## Backend choice

Checked against Cloudflare's own pages on 16 December 2026 (D1 pricing and limits, KV pricing).

| | Needs a card? | Free allowance that matters |
| --- | --- | --- |
| D1 | No. Included in the Workers Free plan | 5 million rows read a day, 100,000 rows written a day, 5 GB total, 10 databases, 2 MB per row |
| Workers KV | No. Included in the Workers Free plan | 100,000 reads a day, only 1,000 writes a day, 1 GB |

Choice: D1. Setups are small relational rows, a church has a handful of them, and even a thousand
users saving a few times a day sits far under 100,000 writes. KV's 1,000 writes a day would be
spent by a few dozen people and its reads are eventually consistent, which makes the conflict rule
below unreliable. R2 is not used (it needs billing, which is what broke deploys in PR #52).
D1 is created with `wrangler d1 create eti` and bound to a new Worker, `workers/accounts`, never to
the static-assets Worker in wrangler.jsonc, which stays storage-free.

## Data model

```
users(id TEXT PK, google_sub TEXT UNIQUE, name TEXT, created_at INT)
setups(user_id TEXT, setup_id TEXT, body TEXT /* JSON, at most 200 KB */, updated_at INT, deleted_at INT NULL,
       PRIMARY KEY (user_id, setup_id))
prefs(user_id TEXT PK, body TEXT, updated_at INT)
```

No email is stored; the Google subject id is enough to recognise a person, and the display name is
only for the Profile screen. `deleted_at` is a tombstone so a delete on one phone reaches the others.

## Sign-in flow

1. Profile offers "Sign in with Google". The native Android Credential Manager sheet opens through
   `@capgo/capacitor-social-login` (8.7.x; 9.x needs Capacitor 9, the app is on 8). No browser redirect.
2. The plugin returns a Google ID token. The app sends it to `POST /auth/google` on the accounts
   Worker, which verifies the signature against Google's published keys, checks audience equals our
   Web client id and the expiry, then upserts the user and returns a session token (random, 30 days,
   stored hashed in D1 as a `sessions` table; sent as a bearer header).
3. The session token lives in Android's secure storage, not localStorage.
4. Signed out is the default. Skipping sign-in never blocks anything.

Google needs an Android OAuth client with package `com.teshlabs.eti` and the SHA-1 of the fixed debug
key (docs/android-signing.md), plus a Web client whose id is the token audience. Both are steps only
Daniel can do; they come last and block nothing else.

## Sync and offline

The phone's IndexedDB stays the source of truth for the screen. When signed in, a small queue
records each changed setup. It pushes when online (`PUT /setups/:id` with the base `updated_at` the
phone last saw) and pulls on app open and on return to the foreground (`GET /setups?since=`). Nothing
waits on the network: a change made offline is saved locally at once and queued. Never while a
service is being listened to, same as updates.

First sign-in: if the phone has setups and the account has none, offer "Add this phone's setups to
your account" (default yes). If both have setups, show them side by side and let the person keep
both; nothing is deleted either way. Same-id setups are handled by the conflict rule.

## Conflict rule

A setup is one unit. If the same setup was changed on two phones while offline, the one with the
later `updatedAt` wins and the other is not discarded: it is kept as a copy named "<name> (other
phone)" so a volunteer can compare them. This is deliberately simple; field-by-field merging could
produce a mixer profile that matches neither phone. Clock skew is bounded by the server stamping
`updated_at` on write and the phone sending the base version, so a stale write is detected (409)
rather than silently overwriting.

## Deleting an account and its data

Profile has "Delete account". The Worker deletes the user's rows from `users`, `setups`, `prefs`
and `sessions` in one batch and returns only after they are gone. The phone keeps its local setups
and goes back to signed out. D1 Time Travel keeps point-in-time backups for 7 days on the free plan;
the Worker states this in the delete confirmation rather than hiding it.

## Build order

1. This document.
2. Sign-in (plugin, accounts Worker `/auth/google`, signed-out unchanged).
3. Sync (queue, push, pull, first-sign-in offer, conflict copy).
4. Profile screen (name, account, venues, sign out, delete).

The new plugin is native, so it belongs in the single native PR with the signing key (Part A step 5).
