#!/usr/bin/env bash
# Checks the pass and fail rules of self-update-verdict.sh against the real log of run 50295315961,
# where the app correctly took a bundle newer than the one read at the start, and against edits of
# that log that must fail.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
verdict="$here/self-update-verdict.sh"
real="$here/fixtures/self-update-run-50295315961.txt"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

expect() {
  local want="$1" name="$2" log="$3" floor="$4"
  if bash "$verdict" "$log" "$floor" >"$tmp/out" 2>&1; then got=pass; else got=fail; fi
  if [ "$got" = "$want" ]; then
    echo "ok: $name"
  else
    echo "WRONG: $name (expected $want, got $got)"; cat "$tmp/out"
    failures=$((failures + 1))
  fi
}

# The run that failed on main: production served f20c80d when it began, b5dab4f had landed by the
# time the app checked, and the app took b5dab4f. That is a pass.
expect pass "newer bundle than the floor" "$real" 202612181203-f20c80d
expect pass "exactly the floor" "$real" 202612181228-b5dab4f

# Production already served something newer than what the app ended on: the app is behind.
expect fail "switched to an older bundle" "$real" 202612181300-0000000

grep -v "Updated to bundle" "$real" > "$tmp/no-switch.txt"
expect fail "never switched" "$tmp/no-switch.txt" 202612181203-f20c80d

grep -v "loaded successfully" "$real" > "$tmp/no-boot.txt"
expect fail "switched but never confirmed the boot" "$tmp/no-boot.txt" 202612181203-f20c80d

cp "$real" "$tmp/rollback.txt"
echo "12-18 12:39:00.000  6518  6584 I CapgoUpdater: Resetting to native" >> "$tmp/rollback.txt"
expect fail "rolled back after switching" "$tmp/rollback.txt" 202612181203-f20c80d

expect fail "production version unreadable" "$real" null

# 19 Dec 2026, run of commit dd84e8b: five merges in one minute all read 202612191120, the app took
# the newest and the verdict called it older because it compared the commits. Same stamp: a pass.
sed 's/202612181228-b5dab4f/202612191120-dd84e8b/g' "$real" > "$tmp/same-minute.txt"
expect pass "same minute as the floor, other commit" "$tmp/same-minute.txt" 202612191120-fb9165a

# Second-precision stamps from then on, against minute stamps either way round.
sed 's/202612181228-b5dab4f/20261219114203-abc1234/g' "$real" > "$tmp/seconds.txt"
expect pass "seconds stamp newer than a minute floor" "$tmp/seconds.txt" 202612191120-dd84e8b
expect fail "seconds stamp older than a minute floor" "$tmp/seconds.txt" 202612191200-0000000
expect pass "seconds stamp newer than a seconds floor" "$tmp/seconds.txt" 20261219114130-fff0000
expect fail "seconds stamp older than a seconds floor" "$tmp/seconds.txt" 20261219114204-0000000

[ $failures = 0 ] && echo "all verdict cases right"
[ $failures = 0 ]
