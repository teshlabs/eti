#!/usr/bin/env bash
# Runs inside the emulator job of .github/workflows/android.yml. Arguments: APKs, each named for
# what it is. For each, installs it fresh, grants the microphone, opens the app and drives its
# WebView with mic-paths-e2e.mjs. Prints the results; the job checks them.
set -u
pkg=com.teshlabs.eti
here="$(cd "$(dirname "$0")" && pwd)"
for apk in "$@"; do
  name=$(basename "$apk" .apk)
  adb uninstall "$pkg" >/dev/null 2>&1 || true
  adb install "$apk" || exit 1
  adb shell pm grant "$pkg" android.permission.RECORD_AUDIO || true
  adb shell pm grant "$pkg" android.permission.POST_NOTIFICATIONS || true
  # The emulator's software renderer sometimes loses the first window (seen in CI as "Failed to
  # find ColorBuffer" and no WebView page), so a launch that offers no page is tried again, up to
  # three times, with the process id read afresh each time.
  ok=0
  for attempt in 1 2 3; do
    adb shell am force-stop "$pkg"
    adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null
    sleep 20
    pid=$(adb shell pidof "$pkg" | tr -d '\r')
    [ -n "$pid" ] || { echo "$name attempt $attempt: the app is not running" >&2; continue; }
    adb forward --remove-all
    adb forward tcp:9222 "localabstract:webview_devtools_remote_$pid" || continue
    if node "$here/mic-paths-e2e.mjs" 9222 > "run-$name.txt"; then
      sed "s/^/$name /" "run-$name.txt" | tee -a mic-paths.txt
      ok=1
      break
    fi
    echo "$name attempt $attempt: could not drive the page" >&2
  done
  [ "$ok" = 1 ] || echo "$name gave no results after three launches" >&2
  adb shell am force-stop "$pkg"
done
