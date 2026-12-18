# Accounts on the server: what Daniel does

Etí keeps working with no server at all. Until the steps below are done, an account lives on one
phone only, exactly as before. Once they are done, the same account works on every phone, venues and
setups follow it, and a forgotten password can be reset by email. Audio, recordings and service
reports never go to the server: it refuses anything but venue and setup settings, and refuses
anything that looks like audio (workers/accounts/src/sync.ts).

## What is built

- `workers/accounts`: a Cloudflare Worker on D1. Sign up, sign in (email or Google), sign out,
  delete account, password reset by email, and settings sync. 22 tests run it against SQLite.
- The app (`apps/web/src/lib/accounts/remote.ts`, `sync.ts`, `service.ts`): syncs shortly after
  each change, on opening and on coming back to the app. When two phones change the same thing:
  - a setup is kept twice, the other phone's copy named "... (this phone)";
  - a venue takes the newer of the two;
  - an edit beats a delete, on either side.
- With no internet: sign-in uses the phone's own copy, sign-up makes the account on the phone and
  puts it on the server at the next sign-in, and deleting the account waits for the internet so the
  server copy goes too.
- Accounts made on a phone before the server existed move up at their next sign-in, venues and all.
- The switch: the app uses the server only when the build has `VITE_ACCOUNTS_URL`. Without it,
  nothing changes.

## Money

Measured from Cloudflare's D1 pricing page (developers.cloudflare.com/d1/platform/pricing, read
17 December 2026): the Workers Free plan includes 5 million rows read a day, 100,000 rows written a
day and 5 GB. Etí's settings are far below that. The page does not say whether Cloudflare asks for a
card before D1 can be used on a free account. **Unverified.** R2 did ask for billing on this account
(see the root wrangler.jsonc); if D1 does the same, stop at step 1 and tell me, and the app simply
stays on one phone.

Resend's free plan (resend.com/pricing, read the same day): 3,000 mails a month, 100 a day. Whether it
asks for a card is not on the page. **Unverified.** Resend only sends to other people from a domain you
own and verify. Without one, leave step 4 out: the app then says "Resetting by email is not switched
on yet" instead of promising a mail.

## Steps (about 10 minutes, on a computer)

1. Deploy the Worker. On your laptop, in the repo:
   ```
   npx wrangler login
   cd workers/accounts
   npx wrangler deploy
   ```
   The first deploy creates the `eti-accounts` database by itself (Wrangler's automatic provisioning)
   and the Worker makes its own tables on its first request. It prints the Worker's address, most
   likely `https://eti-accounts.teshlabs.workers.dev`. Wrangler may write the new database id into
   `wrangler.jsonc`; commit that change.
2. Tell the app where it is. Cloudflare dashboard, Workers and Pages, the `eti` project, Settings,
   Variables and Secrets: add a build variable `VITE_ACCOUNTS_URL` with the address from step 1.
   Rebuild (any push does it).
3. Google sign-in on the server (after docs/google-sign-in.md): in the `eti-accounts` Worker,
   Settings, Variables and Secrets, add a secret `GOOGLE_CLIENT_IDS` with the web client id. The
   Android app's tokens carry the web client id too, so one id covers both. Until then Google sign-in
   keeps working on the phone as it does today.
4. Password reset mail, only once you own a domain:
   - make a Resend account, add and verify the domain, create an API key;
   - add it to the `eti-accounts` Worker as a secret `RESEND_API_KEY`;
   - change `MAIL_FROM` in `workers/accounts/wrangler.jsonc` to a sender on that domain, for example
     `Etí <no-reply@yourdomain>`, and deploy again.

To check it worked: sign up on your phone, make a venue, then sign in with the same email on another
phone or in a browser. The venue appears within a few seconds.

## If it goes wrong

Remove `VITE_ACCOUNTS_URL` and rebuild. The app goes back to accounts on one phone. Everything made
while the server was on is still on each phone.
