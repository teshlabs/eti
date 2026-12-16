# Per-file self-updates

Each build writes `updates/manifest.json` with the bundle zip (kept as a fallback) and a `files`
list: every file in the build with the sha256 of its bytes and the URL it is already served from.
The app passes that list to `@capgo/capacitor-updater` `download({ manifest })`. In 8.54.5 the
native side (CapgoUpdater.isManifestEntryAvailableLocally, DownloadService) reuses any file whose
hash matches the APK's own web assets or an earlier downloaded bundle, and fetches only the rest.
Each file is verified against its own hash. I read this in the plugin source; it has not yet been
run on a phone, so Part A step 1 on a real device is still the proof.

## What a text-only change costs

Measured from a production build of this branch.

| | Download |
| --- | --- |
| Before: whole zip | 18,150,227 bytes (about 17.3 MB) |
| After: changed files only | index.html 1,666 + app script 474,003 raw (about 144,000 gzipped on the wire) + manifest 7,259 |

That is roughly 150 KB instead of 17.3 MB, about 0.8 percent. The 14.9 MB model and 14.8 MB
runtime keep their hashes and come from the APK or the earlier bundle. If a manifest has no
`files` list the app falls back to the zip and its checksum, as before.
