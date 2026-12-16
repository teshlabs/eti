# Installing Etí and how updates reach the phone

## One-time install

Open `https://eti.teshlabs.workers.dev/install` on the phone, signed in to GitHub, and tap
Download. The button points at the `eti-debug.apk` asset of the standing `latest-debug`
GitHub Release, which Android CI replaces after every merge to main. Nothing to configure:
it uses the workflow's own `GITHUB_TOKEN`.

## Every update after that

1. A merge to main triggers Cloudflare's own git deploy of `apps/web/dist`.
2. `npm run build -w @eti/web` runs `scripts/emit-update-bundle.ts`, which writes
   `dist/updates/manifest.json` and `dist/updates/<version>.zip` into that same deploy.
3. When the app is opened, it reads the manifest from the one trusted origin, checks the
   native-version gate, downloads the zip, verifies its SHA-256, and switches to it on the
   next open. If the new bundle fails to start, it rolls back on its own.

No Cloudflare storage, no API token and no billing are involved. Do not add an R2 binding to
`wrangler.jsonc`: R2 cannot be enabled on this account without billing, and a binding to a
bucket that does not exist fails the whole production deploy, which stops updates entirely.

## When a new install is needed

Only when a change needs native code the installed APK lacks (a new Capacitor plugin, a
manifest permission). Then bump `MIN_NATIVE_VERSION` in `emit-update-bundle.ts`; the app
says so instead of loading a bundle it cannot run, and the install link has the new APK.
