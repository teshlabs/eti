# Build prompt: drop R2, fix native feel, scope accounts and venues

Give this whole prompt to Claude Code as one continuous session. It covers three
pieces of work. Do Part A first (it is a real bug, not a nice-to-have), then
Part B, then Part C. Open separate PRs per the repo's small-PR rule, but do not
stop between them to ask permission — work through all three, then report back.

Scope rule, as always: do not touch packages/dsp, packages/engine or
packages/knowledge. Everything here is front-end, deploy config, and new,
clearly-separated backend surface for accounts.

## Part A — Remove R2 entirely; it was blocking production deploys

Cloudflare R2 requires the account to have billing enabled before it will even
activate, which is a hard blocker we are not going to ask for. Worse: R2 is not
needed anywhere in this pipeline, because the actual self-update mechanism
(apps/web/scripts/emit-update-bundle.ts, writing to apps/web/dist/updates/)
already rides on Cloudflare's existing git-triggered static-asset deploy with
no Worker, no bucket, and no new secret — confirmed by reading that script and
wrangler.jsonc. R2 was only ever used for one thing: serving the debug APK
itself from the /install page.

1. Check first whether wrangler.jsonc's `r2_buckets` binding pointing at a
   bucket that does not exist (`eti-installs` was never created — R2
   activation failed on payment) is why
   `https://eti.teshlabs.workers.dev/updates/manifest.json` currently falls
   back to index.html instead of serving JSON, i.e. the whole production
   deploy of main has likely been failing silently since the OTA PR merged.
   Confirm this against whatever deploy logs/checks are reachable, fix it, and
   do not consider this part done until that manifest URL actually returns
   real JSON in production.
2. Remove the R2 dependency completely:
   - Delete `r2_buckets` from wrangler.jsonc.
   - Delete workers/site entirely (its only job was serving /install and the
     APK from R2; neither needs a Worker once R2 is gone). Revert
     wrangler.jsonc's `main` and `assets.run_worker_first` so the project goes
     back to being pure static assets, the simplest config that works.
   - Replace the dynamic /install page with a plain static page at
     apps/web/public/install.html (or wherever the build already serves static
     public files from), so it ships with the normal site deploy, no custom
     logic needed.
3. Give the debug APK a stable home with no billing requirement: in
   .github/workflows/android.yml's debug job, after building, publish it as an
   asset on a standing GitHub Release (e.g. tag `latest-debug`), overwriting
   the asset each run, using the workflow's own built-in `GITHUB_TOKEN` (no new
   secret). Point install.html's download link at that Release asset's URL.
   This needs Daniel to be signed into GitHub in his phone's browser, which he
   already is — this is the same thing he just used successfully to get the
   first APK.
4. Remove the now-unused `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` checks
   from android.yml's debug job, and remove docs/cloudflare-install.md's
   instructions for setting them up, replacing it with the much shorter actual
   process (nothing to configure beyond the repo existing).
5. Test plan: confirm `npm run build -w @eti/web` still produces
   dist/updates/manifest.json locally; confirm the production site serves it
   for real after deploy; confirm install.html's download link resolves to a
   real APK; keep every existing self-update test passing unchanged.

## Part B — Make it feel like a native app, not a WebView demo

Audit found four concrete, specific gaps (not a vague "make it feel better"
ask):

1. **Navigation has no real transition.** The View Transitions API
   (apps/web/src/theme/theme.ts, theme.css) is wired only for theme switching.
   Give screen-to-screen navigation (Live ↔ Setup ↔ Home ↔ Reports, and any
   push/pop within a screen) the same real transition treatment, using the
   timings and easing already specified in docs/design-v2.md — not a new,
   invented animation language.
2. **The WebView still behaves like a browser tab.** Nowhere in the CSS is
   `touch-action`, `overscroll-behavior`, `-webkit-tap-highlight-color`, or
   `user-select` tuned. Add these globally: no blue/gray tap flash on buttons
   and interactive elements, no accidental text selection on UI chrome (inputs
   and genuinely selectable text excepted), scroll/overscroll behavior that
   matches native Android fling and does not rubber-band or glow like a
   website. Also add `viewport-fit=cover` and `user-scalable=no` to the
   viewport meta tag in index.html, and audit that safe-area insets specified
   in design-v2 are actually applied everywhere, not just where it was
   convenient.
3. **Haptics exist on exactly one screen.** `Haptics` is only used in
   Live.svelte. Audit every interactive control across every screen (Setup's
   toggles and the chip grid, Home's setup switcher and its Change/Add/Rename/
   Copy/Delete actions, the tab bar, the theme picker) and wire haptic
   feedback consistently and appropriately (light impact on a toggle, a
   selection tick on switching tabs or setups, and so on) — matching what the
   Component list in docs/design-v2.md already implies these controls are.
4. **General native-shell polish**, checked explicitly, each with a pass/fail
   noted in the PR: Android's back gesture navigates app state correctly
   rather than ever unexpectedly backing out of the app; no flash of
   unstyled/white content between native splash and first paint; the WebView's
   own scrollbar is hidden everywhere; status bar and navigation bar stay
   correctly themed on every screen, not only the ones covered so far.

Deliverable: a specific punch list in the PR description of what was wrong,
matched one-for-one against the four points above, each marked fixed, with
screenshots (via the artifact-emulator check, and a real on-device check where
that tool cannot show it, such as haptics or the back gesture) rather than
claims.

## Part C — Scope accounts, profiles and multi-venue setups (architecture only, this part)

Do not build this in this same PR series. Write
`docs/accounts-and-venues.md` defining:

- **What already exists:** the local "Your setup" switcher on Home (Change
  this setup / Add a setup / Rename / Copy / Delete) is already a local
  multi-setup system. This work is "add an account layer on top of it", not
  "build multi-setup from zero."
- **Sign-in:** Google Sign-In via a Capacitor plugin, since the goal is one
  account usable across phones.
- **What syncs, and what never does:** per-account, cloud-synced: the list of
  setups (venue name, mixer profile, input/channel mapping, calibration data,
  per-instrument balance targets, and any other config currently stored only
  in local storage). Audio itself never leaves the device, in sync or
  otherwise — that rule in CLAUDE.md does not change for this feature, and the
  doc must say so explicitly as a hard constraint, not an aside.
- **Where the data lives:** propose Cloudflare D1 or Workers KV for small
  per-user JSON, both of which are free-tier-available without requiring
  billing to be enabled (confirm this directly against current Cloudflare
  documentation before relying on it — do not repeat the R2 surprise).
- **Conflict handling:** what happens when the same account is logged in on
  two phones and both change the same setup offline.
- **An ordered, small-PR work plan:** sign-in UI first (useless on its own but
  reviewable) → local setups continue working offline exactly as now,
  unconditionally, account or not → cloud sync of setups → conflict
  resolution.

Report back with the doc link and a one-paragraph summary of the proposed
approach before writing any implementation code for this part.
