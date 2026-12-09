# 0002: Recordings in R2, read through a read-only Worker

Date: 2026-12-09. Status: accepted.

## Decision

Recorded services live in a private R2 bucket (`eti-recordings`). They are read for
replay through `workers/recordings`, a read-only Worker bound to the bucket and guarded by
one bearer token held as a Worker secret. Uploads go in through the R2 dashboard.

## Why

- R2 access keys work only with S3 signing, which needs the secret key inside whatever
  signs the request. The cloud session can attach a bearer credential to a request but
  cannot hold a signing key out of the repo and out of plain-text environment variables.
- A read-only Worker needs only a token, which fits that mechanism, gives no way to write
  or delete, and is revoked by deleting one secret.
- The bucket stays private, with no public address.

## Consequences

- One more small Worker to deploy and keep, with its own tests.
- The token is a long random string, compared in constant time; the Worker refuses to run
  without one of at least 32 characters.
- Development and opt-in programme use only. Nothing in the shipping app uploads audio.
