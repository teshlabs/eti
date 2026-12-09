# Recordings in R2

Recorded services (see `docs/recording-guide.md`) are kept in a private Cloudflare R2
bucket called `eti-recordings`, so they can be replayed through the engine without being
committed to the repository or passed around by hand. This is a development and opt-in
programme tool only. Audio never leaves the phone in the shipping app.

## How it fits together

    phone  --upload in the R2 dashboard-->  R2 bucket eti-recordings (private)
                                                |
                         workers/recordings  (read-only Worker, bearer token)
                                                |
                       tools/replay "fetch" (list, get, all)  -->  replay

R2 access keys only work with S3 request signing, which the cloud session cannot do
without holding the secret key itself. So the key is not used for reading. Instead a
tiny Worker bound to the bucket offers a read-only list and download, protected by one
random token. The bucket stays private, the token is a Worker secret, and the session
holds the token only as a network credential that the proxy attaches to requests, so
nothing secret is in the repository, in a file, or in an environment variable.

## One-time setup, from a phone

Use Chrome, and the Cloudflare dashboard at dash.cloudflare.com. If a page looks cramped,
Chrome's menu has "Desktop site". Menu names change now and then, so go by the words.

1. Create the bucket
   - R2 object storage, then Create bucket.
   - Name: `eti-recordings`. Location: Automatic. Storage class: Standard.
   - Leave public access off. Do not turn on the r2.dev address or a custom domain.

2. Deploy the reader Worker (after the pull request with `workers/recordings` is merged)
   - Workers and Pages, Create application, import a Git repository, choose `teshlabs/eti`.
   - Project name: `eti-recordings` (it must match the name in `workers/recordings/wrangler.jsonc`).
   - Production branch: `main`. Root directory: `workers/recordings`.
   - Build command: leave empty. Deploy command: `npx wrangler deploy`.
   - Save and deploy. The bucket link is in the wrangler file, so there is nothing to bind by hand.
   - Until the next step the Worker answers "Not configured": it refuses to run without a token.

3. Set the read token
   - Make a random token of at least 40 characters. On Android, tap the password field in your
     password manager or Chrome's "Suggest strong password" and copy it. Keep a copy in your password manager.
   - Open the `eti-recordings` Worker, Settings, Variables and Secrets, Add.
   - Type: Secret. Name: `READ_TOKEN`. Value: the token. Deploy.

4. Tell me the Worker address
   - It is shown on the Worker's page, like `https://eti-recordings.<your-name>.workers.dev`.
   - Send me the address only. I will ask the app for the token through a secure form on your
     screen. You paste the token there, never into the chat.

## Uploading, each Sunday

1. In the Etí app (Developer mode), tap Save on each part. Files land in your phone's Downloads.
2. Cloudflare dashboard, R2 object storage, `eti-recordings`, Objects, Upload.
3. Choose the files from Downloads. Do not rename them. Upload.
4. Add a notes file named like the recording, for example
   `eti_2026-12-13_1015_service_notes.txt`: which church and hall, where the phone sat, and
   anything that rang or went wrong, with times.
5. When all parts show in the bucket, delete the recording from the phone (Recordings on this phone, Delete).

The R2 documentation I could find states a 300 MB limit for uploads through its REST
endpoint and does not state a limit for the dashboard's own upload button. Etí's parts are
at most about 170 MB. If the dashboard refuses one, tell me and I will make the parts 10
minutes long (about 58 MB).

## How I read them

- The fetch tool is `tools/replay`: `npm -w @eti/replay run fetch -- list`, `get <name>`, or `all`.
  It saves into `.recordings/`, which is ignored by Git (as is every `.wav`), skips files already
  downloaded at the right size, and refuses a download that comes up short.
- The address is read from `ETI_RECORDINGS_URL`. On your own computer you can also set
  `ETI_RECORDINGS_TOKEN`; the tool sends it as a bearer token and never prints or stores it.
- In the cloud session the token is a network credential saved on the session's environment. The
  proxy adds it to requests to your Worker's address, so my commands never see it. If a session
  does not have it, I will say so and ask again; I will not work around it.
- The replay regression test (Phase 1 task 12) runs over `.recordings/` when the files are
  present and is skipped, with a clear message, when they are not, so CI never needs the token.

## Rotating, ending, removing

- Rotate the token: change `READ_TOKEN` in the Worker, then I update the saved credential.
- Stop all access: delete the `READ_TOKEN` secret or the Worker. The Worker fails closed.
- Remove recordings: delete the objects in the R2 dashboard. Delete them when the tests no longer
  need them, or when the church asks.
- Consent: the recordings contain the congregation's voices. Keep the pastor's agreement, say
  what the recordings are for, and delete on request (plan section 9).

## Cost

At the time of writing R2 has a free monthly allowance of 10 GB stored, and reads through a
Worker cost no egress fee. A two-hour service is about 700 MB, so the first ten or so services
cost nothing. Check Cloudflare's R2 pricing page before relying on that.
