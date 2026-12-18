#!/usr/bin/env bash
# Reserve one screenshot slot for this run. The fourth capture is refused.
# Separate shell calls share a counter file, so the cap survives one command.
#
#   bash tools/skilltree-content/screenshot_cap.sh
#   bash tools/skilltree-content/screenshot_cap.sh --reset
#
# --reset and SKILLTREE_SCREENSHOT_CAP_OVERRIDE=1 are for tests. Agents leave
# both unset. SKILLTREE_SCREENSHOT_CAP_FILE points the counter at a private
# path so tests do not share the run's counter. A counter that cannot be
# read or written refuses the shot (fail closed) instead of allowing it.
set -eu

limit=${SKILLTREE_SCREENSHOT_CAP_LIMIT:-3}
file=${SKILLTREE_SCREENSHOT_CAP_FILE:-${TMPDIR:-/tmp}/skilltree-screenshot-cap.count}
override=0
if [[ ${SKILLTREE_SCREENSHOT_CAP_OVERRIDE:-} == 1 ]]; then
  override=1
fi

usage() {
  echo "usage: screenshot_cap.sh [--reset]" >&2
  echo "refuses the 4th screenshot. --reset is for tests." >&2
  exit 2
}

reset=0
if [[ $# -gt 1 ]]; then
  usage
fi
if [[ ${1:-} == --reset ]]; then
  reset=1
elif [[ $# -eq 1 ]]; then
  usage
fi

if ! [[ $limit =~ ^[0-9]+$ ]] || [[ $limit -lt 1 ]]; then
  echo "screenshot cap: limit must be a positive integer" >&2
  exit 2
fi

dir=$(dirname "$file")
mkdir -p "$dir"
touch "$file"
# Hold the lock for the read-modify-write so two captures cannot both pass.
exec 9>>"$file.lock"
flock 9

if [[ $reset -eq 1 ]]; then
  printf '0\n' > "$file"
  echo "screenshot cap reset"
  exit 0
fi

# An empty counter is a new run. A read that fails (permissions, a directory)
# must not be treated as empty, or the next shot would reset the count to 1.
if ! raw=$(cat "$file" 2>/dev/null); then
  echo "screenshot cap: counter is unreadable ($file); refusing the shot" >&2
  exit 2
fi
raw=${raw//$'\n'/}
if [[ -z $raw ]]; then
  raw=0
fi
if ! [[ $raw =~ ^[0-9]+$ ]]; then
  echo "screenshot cap: counter is unreadable ($file); refusing the shot" >&2
  exit 2
fi

count=$((raw + 1))
printf '%s\n' "$count" > "$file"
if [[ $count -gt $limit && $override -ne 1 ]]; then
  echo "screenshot cap: refusing screenshot ${count} (limit ${limit} per run). Reset with screenshot_cap.sh --reset only in tests." >&2
  exit 2
fi
if [[ $override -eq 1 && $count -gt $limit ]]; then
  echo "screenshot ${count}/${limit} override"
  exit 0
fi
echo "screenshot ${count}/${limit}"
