# Publishing the install link to Cloudflare

Daniel gets the app from one link, `/install` on the site Cloudflare already serves, not from
a GitHub artifact. That page and the debug APK behind it are published by Android CI after
every merge to main, by writing straight into an R2 bucket on the same Cloudflare account
that already deploys the site. This needs two things set up once, by whoever manages that
Cloudflare account, before the link starts working.

## 1. Make the R2 bucket

In the Cloudflare dashboard, or from a computer with `wrangler` logged in:

```
npx wrangler r2 bucket create eti-installs
```

The name must be exactly `eti-installs`; it is already wired into `wrangler.jsonc` and
`workers/site`.

## 2. Make an API token for CI

Cloudflare dashboard, then My Profile, then API Tokens, then Create Token, then Custom
Token. Give it:

- Permissions: Account, Workers R2 Storage, Edit.
- Account Resources: the Tesh Labs account only.

Name it something like `eti-ci-r2`. Copy the token once; Cloudflare will not show it again.

## 3. Save two repository secrets

On github.com open the repo, then Settings, then Secrets and variables, then Actions, then
New repository secret. Add:

| Name | Value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | the token from step 2 |
| `CLOUDFLARE_ACCOUNT_ID` | the account ID shown on the right of the Cloudflare dashboard's overview page |

Neither value goes in the repo; both live only in GitHub's secret store, read by Android
CI's debug job and nowhere else.

## What happens without this

Until these are set, the debug job still builds the APK and still uploads it as a GitHub
Actions artifact, exactly as before. It skips the Cloudflare upload step and prints a
warning in the run's log; `/install` on the site then answers with the plain "not built
yet" page until the first successful upload after these secrets are added.

## Checking it worked

After the next push to main, open `https://eti.teshlabs.workers.dev/install` (or wherever
the site's custom domain is pointed) on a phone. It should offer the APK for download
straight away, with no sign-in.
