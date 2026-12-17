# Native changes waiting for the one reinstall

Everything here changes the installed app (the APK), not the web bundle. Land them together in one
native PR, then bump `MIN_NATIVE_VERSION` in apps/web/scripts/emit-update-bundle.ts once, so Daniel
reinstalls at most once. Until then every web change reaches his phone by self-update.

Already written on this branch (needs the next APK to take effect; the web code tolerates the old one):
- EtiBarsPlugin: navigation bar colour and icon tone, and the saved page colour that MainActivity
  paints on the web view before any page loads.
- Launch theme: splash in the default page colour with the app icon, handed to the app theme with no
  white frame; navigation bar colour in the base theme.
- `windowSoftInputMode=adjustResize` so the keyboard resizes the window; the web side then scrolls the
  focused field to the middle.
- Edge to edge around the camera cutout: the window, status bar and navigation bar take the theme's page
  colour (no black strip), `layoutInDisplayCutoutMode=shortEdges` lets the window run into the cutout on
  every edge, and the web view already asks for `viewport-fit=cover`, so on a phone with a punch-hole or a
  notch the screen wraps around it. On an iPhone with a Dynamic Island the same `viewport-fit=cover` and
  `env(safe-area-inset-*)` rules apply if an iOS build is made; the app ships on Android today.
- capacitor.config.json `backgroundColor`.

Still to come, from Part D:
- `@capgo/capacitor-social-login` (8.7.x) for Google sign-in, and its manifest entries.
- The fixed debug signing key (secrets only, no APK change, but Google's OAuth client needs its SHA-1).

`MIN_NATIVE_VERSION` is not bumped yet, deliberately: the new web code runs on the current APK (the bars call
fails quietly), so bumping now would only block updates for no gain. Bump it in the PR that adds sign-in,
because a bundle that offers sign-in cannot work without the plugin.

Not verifiable here: this container has no Android SDK, so the Java and XML above are compiled only by
the Android workflow in CI. Check that build before relying on it.

Added by the product redesign (web only this round):
- Google sign-in on Android: the Android build cannot use the web button. It needs
  `@capgo/capacitor-social-login`, an OAuth client ID of type Android (package `com.teshlabs.eti` and the
  signing key's SHA-1, see android-signing.md) plus the web client ID as the server client ID, and a call
  in apps/web/src/lib/accounts/google-button.ts to use the plugin when `Capacitor.isNativePlatform()`.
  The web code already returns an ID token to `AccountService.signInGoogle`, so only the token source changes.
- System bars for the new screens: Gate and Profile read the same theme tokens, so the bars follow
  automatically; the welcome screen should ask EtiBars for the page colour on first paint.
- Secure storage: accounts live in IndexedDB. Android's WebView storage is private to the app, but when
  the database arrives the session token should move to Android secure storage.

Added by the design v3 round (web only this round; nothing under apps/android was touched):
- The page colour changed. The new default theme is Dark with base `#0b0d10`; Light is `#f2f4f7`. The
  Android values still carry the old Graphite `#151412`: `colors_eti.xml` (`eti_base`),
  `EtiBarsPlugin.java` and `capacitor.config.json` `backgroundColor`. Change all three to `#0b0d10` in
  the native PR so the splash, the status and navigation bars and the web view's first frame match the
  app's first paint. The web side already sends the real colour through EtiBars at runtime, so until then
  only the first fraction of a second can show the old colour.
- Light theme system bars: the status and navigation icon tone must follow the theme (dark icons on
  Light). `EtiBars` already takes the tone; check it on a device with Light chosen.
- The launch splash should use the ear mark on the new base colour (the mark is `ui/Mark.svelte`; the
  vector is in the `Icon`-style path inside it).
