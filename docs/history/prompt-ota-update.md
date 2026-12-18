# Prompt: one install, then self-updating forever

Paste everything below the line into your Claude Code session on teshlabs/eti (the
same session that built the redesign, or a fresh one; either is fine for this).

Daniel will install one APK, once. After that, every change merged to main must reach
his phone on its own, the next time he opens the app, with no second APK, ever, unless
a native change genuinely requires one. Build that pipeline now, completely: do not
hand back a half version that still needs a manual download for ordinary changes.

---

## 1. Self-updating web bundle

Add `@capgo/capacitor-updater` in self-hosted, manual mode (no Capgo cloud account,
no paid service; it is free and open source for this mode). Wire it so:

- On every merge to main, after the existing build step, CI packages the built web
  app (`apps/web/dist`) as the plugin expects (its own zip format), computes a
  version string from the commit (short SHA plus date is fine, human-readable), and a
  SHA-256 checksum of the bundle.
- CI publishes that bundle and a small JSON manifest (`version`, `url`, `checksum`,
  `minNativeVersion`) to our own Cloudflare Worker, at a fixed path the app always
  checks, for example `/updates/manifest.json` and `/updates/<version>.zip`. No third
  party service holds this; it is our own Worker, same place the web app already
  deploys to.
- The app checks the manifest when it is opened (not on a timer while running, and
  never while a service is actively being listened to). If the manifest's version is
  newer than the bundle currently active, it downloads the zip in the background,
  verifies its SHA-256 against the manifest before doing anything else with it, and
  only then tells the plugin to set it as the next bundle. The switch happens on the
  next app start, never while the current session is open, and never while listening
  is active even in the background.
- **Safety, not an afterthought:** the manifest and the bundle are only ever fetched
  from our known Cloudflare origin over HTTPS; reject anything else. The checksum
  check is not optional and not logged-but-ignored on failure: a bundle that fails
  its checksum is discarded and never activated, and the app keeps running the one it
  had.
- **Rollback:** if the newly activated bundle fails to boot (a JS error during start,
  or it calls a native API the installed app does not have), the app automatically
  reverts to the last bundle that worked and keeps running, without the volunteer
  having to do anything. Write a real test for this: simulate a boot failure in the
  new bundle and confirm the previous one takes over.
- **Native version gate:** the manifest's `minNativeVersion` is compared against the
  installed app's native version before a bundle is even downloaded. A bundle that
  needs a newer native shell than what is installed is skipped, and the app tells
  Daniel plainly that this update needs a new APK, with why, rather than failing
  silently or crashing. This is the only path by which Daniel should ever see "you
  need to reinstall" again, and it should be rare.
- Add a small, honest line somewhere sensible (About or Settings is fine) showing the
  current bundle version and when it last checked for an update, plus a manual "Check
  now" action, so this is never a black box.

## 2. One link, no GitHub, no zip

Add a step to the Android workflow so that, on every push to main, after the debug
APK is built, it is also published to our own Cloudflare Worker at a fixed, plain
address, for example `/install`, alongside a tiny page explaining what it is and how
to install it (allow unknown sources, tap to install). This replaces the GitHub
Actions artifact as the way Daniel gets the app onto his phone: he opens one link in
his phone's browser, downloads one file, installs it once. Keep the GitHub Actions
artifact too, as a backup, but the Cloudflare link is the one Daniel will actually
use, so make sure it genuinely works end to end, tested by actually fetching it, not
assumed from the YAML.

Do not require a GitHub login for this page or the file behind it; it has to be
plain, direct and work for someone who is not signed into anything.

## 3. CI triggers

The existing `.github/workflows/android.yml` only builds a debug APK on pushes to
`phase-6` and `rework/**`. Add `main` to that list, so every merge from here on
produces a fresh debug build automatically, feeding both the manifest in part 1 and
the install page in part 2. Leave the signed release job as it is; it already
triggers on a version tag and needs Daniel to add his signing secrets once, which is
a separate, already-documented step (`docs/android-signing.md`) that does not block
this work.

## 4. What Daniel actually does, once this is built

Write this out plainly at the end of your reply, because it is the one manual step
left: Daniel opens the install page from part 2 on his phone, installs the one APK it
gives him, opens Etí, and from then on every merge to main reaches his phone on its
own the next time he opens the app. Tell him clearly if anything about that sequence
does not hold yet.

## Everything else, same as always

- Nothing in packages/dsp, packages/engine, packages/knowledge, packages/mixers,
  packages/ml, workers/brain or the real app's existing behaviour changes. This is
  delivery plumbing, not a feature change.
- TypeScript strict, no emojis, no secrets in the repo (the Cloudflare side needs no
  new secret beyond what already deploys the Worker; if it does need one, say exactly
  what and why, and that it goes in Cloudflare's own secret store, never the repo).
- Real tests for the update-check logic: version comparison, checksum verification
  and rejection, defer-while-listening, and the rollback-on-boot-failure case above.
  Do not ship this without that last test; it is the one that matters most, since a
  bad self-update with no rollback is worse than no self-update at all.
- Small pull requests, one idea each, CI green on each, screenshots or a short
  description of the install page, the Cloudflare preview and production links in
  each PR description. Do not merge; Daniel does, after he tries the install link
  himself.

Reply with: the PR or PRs opened, the exact install-page URL once it is live, and
anything in this that could not be built exactly as asked, with the reason, so Daniel
can decide rather than find out later.
