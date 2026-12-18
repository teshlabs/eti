#!/usr/bin/env bash
# Runs inside the emulator job of .github/workflows/android.yml. Arguments: the APK, and the
# bundle version production serves. Exits non-zero unless the app moved to that bundle and the
# new code booted without the updater rolling it back.
set -u
apk="$1"
want="$2"
pkg=com.teshlabs.eti
log=self-update-logcat.txt

adb install "$apk" || exit 1
# Grant the microphone up front so no permission dialog sits over the WebView.
adb shell pm grant "$pkg" android.permission.RECORD_AUDIO || true
adb logcat -c

launch() { adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null; }
seen() { adb logcat -d -s CapgoUpdater:* Capacitor-updater:* Capacitor/Console:* Capacitor:* chromium:* > "$log"; grep -q "$1" "$log"; }

launch
# The check runs as the app opens; the download reuses unchanged files, so it is short.
for i in $(seq 1 60); do
  sleep 5
  if seen "$want"; then break; fi
done
sleep 20

# Going to the background is when a queued update is applied.
adb shell input keyevent KEYCODE_HOME
for i in $(seq 1 24); do
  sleep 5
  if seen "Updated to bundle: $want"; then break; fi
done

# Cold start on the new code. It must call notifyAppReady within 10 s or the updater rolls back.
adb shell am force-stop "$pkg"
launch
sleep 30
adb logcat -d -s CapgoUpdater:* Capacitor-updater:* Capacitor/Console:* Capacitor:* > "$log"

# The evidence, in the job log itself, since artifacts are not always easy to open.
echo "---- updater lines ----"
grep -E "manifest|[Dd]ownload|[Nn]ext bundle|Updated to bundle|loaded successfully|Resetting|Reset failed|$want" "$log" | cut -c1-300 | tail -60

ok=1
grep -q "Updated to bundle: $want" "$log" || { echo "FAIL: never switched to $want"; ok=0; }
grep "loaded successfully" "$log" | grep -q "$want" || { echo "FAIL: the new code never confirmed it booted"; ok=0; }
if grep -qE "Resetting to native|Resetting to: |Reset failed|Error during installNext" "$log"; then
  echo "FAIL: the updater rolled back or failed"
  ok=0
fi
[ $ok = 1 ] && echo "PASS: the app updated itself to $want and the new code booted"
[ $ok = 1 ]
