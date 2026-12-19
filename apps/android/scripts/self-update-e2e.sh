#!/usr/bin/env bash
# Runs inside the emulator job of .github/workflows/android.yml. Arguments: the APK, and the
# bundle version production served when the job began. Exits non-zero unless the app moved to that
# bundle or a newer one and the new code booted without the updater rolling it back; the rules are
# in self-update-verdict.sh.
set -u
apk="$1"
floor="$2"
here="$(cd "$(dirname "$0")" && pwd)"
pkg=com.teshlabs.eti
log=self-update-logcat.txt

adb install "$apk" || exit 1
# Grant the microphone up front so no permission dialog sits over the WebView.
adb shell pm grant "$pkg" android.permission.RECORD_AUDIO || true
adb logcat -c

launch() { adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null; }
refresh() { adb logcat -d -s CapgoUpdater:* Capacitor-updater:* Capacitor/Console:* Capacitor:* chromium:* > "$log"; }
# A merge while this job builds deploys a newer bundle than the floor, and the app takes that one,
# so the waits below look for the floor or anything newer rather than the floor by name.
newest() { grep -oE "$1[0-9]{12,14}-[0-9a-z]+" "$log" | sed "s/^$1//" | sort | tail -1; }
# Stamps are twelve digits (to the minute) or fourteen (to the second); compare them as seconds.
to_seconds() { local d="${1%%-*}"; [ ${#d} -eq 12 ] && d="${d}00"; echo "$d"; }
reached() { local v; v=$(newest "$1"); [ -n "$v" ] && [ "$(to_seconds "$v")" -ge "$(to_seconds "$floor")" ]; }

launch
# The check runs as the app opens; the download reuses unchanged files, so it is short.
for i in $(seq 1 60); do
  sleep 5
  refresh
  if reached '"version":"'; then break; fi
done
sleep 20

# Going to the background is when a queued update is applied.
adb shell input keyevent KEYCODE_HOME
for i in $(seq 1 24); do
  sleep 5
  refresh
  if reached "Updated to bundle: "; then break; fi
done

# Cold start on the new code. It must call notifyAppReady within 10 s or the updater rolls back.
adb shell am force-stop "$pkg"
launch
sleep 30
adb logcat -d -s CapgoUpdater:* Capacitor-updater:* Capacitor/Console:* Capacitor:* > "$log"

# The evidence, in the job log itself, since artifacts are not always easy to open.
echo "---- updater lines ----"
grep -E "manifest|[Dd]ownload|[Nn]ext bundle|Updated to bundle|loaded successfully|Resetting|Reset failed|$floor" "$log" | cut -c1-300 | tail -60

bash "$here/self-update-verdict.sh" "$log" "$floor"
