#!/usr/bin/env bash
# Decides whether a self-update run passed, from its updater log. Arguments: the log, and the bundle
# version production served when the run began (the floor).
#
# Why a floor and not an exact version: production is read before the APK is built and the
# emulator boots, which takes minutes. A merge in that time deploys a newer bundle, and the app is
# right to take it (run 50295315961 did, and failed only because it was expected to take the older
# one). So the run passes on the newest bundle the app switched to, as long as it is not older than
# the floor. Staying on the built-in code, switching to something older, never confirming the boot,
# or any rollback still fails.
set -u
log="$1"
floor="$2"

# Bundle versions are a UTC stamp, a dash and the commit: twelve digits to the minute until
# 19 Dec 2026 (202612181228-b5dab4f), fourteen to the second since (20261219114203-abc1234). The
# stamp orders them by time; the two lengths are compared as numbers, the minute stamp padded with
# 00 seconds. Two versions with the same stamp cannot be ordered, so neither counts as older.
stamp_re='^[0-9]{12,14}-[0-9a-z]+$'
if ! [[ "$floor" =~ $stamp_re ]]; then
  echo "FAIL: production's version '$floor' is not a bundle version"
  exit 1
fi
to_seconds() { local d="${1%%-*}"; [ ${#d} -eq 12 ] && d="${d}00"; echo "$d"; }
not_older() { [ "$(to_seconds "$1")" -ge "$(to_seconds "$2")" ]; }

got=$(grep -oE "Updated to bundle: [0-9]{12,14}-[0-9a-z]+" "$log" | tail -1 | sed 's/^Updated to bundle: //')

ok=1
if [ -z "$got" ]; then
  echo "FAIL: the app never switched to a downloaded bundle"
  ok=0
elif ! not_older "$got" "$floor"; then
  echo "FAIL: the app switched to $got, older than production's $floor"
  ok=0
elif ! grep "loaded successfully" "$log" | grep -q "\"version\":\"$got\""; then
  echo "FAIL: the new code $got never confirmed it booted"
  ok=0
fi
if grep -qE "Resetting to native|Resetting to: |Reset failed|Error during installNext" "$log"; then
  echo "FAIL: the updater rolled back or failed"
  ok=0
fi
[ $ok = 1 ] && echo "PASS: the app updated itself to $got (production served $floor at the start) and the new code booted"
[ $ok = 1 ]
