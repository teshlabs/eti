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
  adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null
  sleep 20
  pid=$(adb shell pidof "$pkg" | tr -d '\r')
  adb forward --remove-all
  adb forward tcp:9222 "localabstract:webview_devtools_remote_$pid" || exit 1
  node "$here/mic-paths-e2e.mjs" 9222 | sed "s/^/$name /" | tee -a mic-paths.txt
  adb shell am force-stop "$pkg"
done
