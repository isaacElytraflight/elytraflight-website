#!/usr/bin/env bash
# The screenshot counter allows three captures and refuses the fourth.
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
cap="$root/tools/skilltree-content/screenshot_cap.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export SKILLTREE_SCREENSHOT_CAP_FILE="$tmp/count"
unset SKILLTREE_SCREENSHOT_CAP_OVERRIDE

bash "$cap" --reset >/dev/null
for n in 1 2 3; do
  out=$(bash "$cap")
  if [[ $out != "screenshot $n/3" ]]; then
    echo "shot $n was '$out'" >&2
    exit 1
  fi
done

set +e
out=$(bash "$cap" 2>"$tmp/err")
code=$?
set -e
if [[ $code -eq 0 ]]; then
  echo "fourth screenshot was allowed: $out" >&2
  exit 1
fi
if ! grep -q 'refusing screenshot 4' "$tmp/err"; then
  echo "fourth refusal was unclear" >&2
  cat "$tmp/err" >&2
  exit 1
fi

# A second call after the refusal still refuses, and reset starts over.
set +e
bash "$cap" >/dev/null 2>"$tmp/err"
code=$?
set -e
if [[ $code -eq 0 ]] || ! grep -q 'refusing screenshot 5' "$tmp/err"; then
  echo "fifth screenshot was not refused as screenshot 5" >&2
  cat "$tmp/err" >&2
  exit 1
fi

out=$(bash "$cap" --reset)
if [[ $out != "screenshot cap reset" ]]; then
  echo "reset said '$out'" >&2
  exit 1
fi
out=$(bash "$cap")
if [[ $out != "screenshot 1/3" ]]; then
  echo "after reset got '$out'" >&2
  exit 1
fi

# Fill to the cap again, then the test-only override may pass the next one.
bash "$cap" >/dev/null
bash "$cap" >/dev/null
export SKILLTREE_SCREENSHOT_CAP_OVERRIDE=1
out=$(bash "$cap")
if [[ $out != "screenshot 4/3 override" ]]; then
  echo "override said '$out'" >&2
  exit 1
fi
unset SKILLTREE_SCREENSHOT_CAP_OVERRIDE

printf 'nope\n' > "$SKILLTREE_SCREENSHOT_CAP_FILE"
set +e
bash "$cap" >/dev/null 2>"$tmp/err"
code=$?
set -e
if [[ $code -eq 0 ]] || ! grep -q 'unreadable' "$tmp/err"; then
  echo "corrupt counter was not refused" >&2
  cat "$tmp/err" >&2
  exit 1
fi

# A counter the process cannot read is not an empty file. Refuse, and do not
# replace the stored count.
printf '2\n' > "$SKILLTREE_SCREENSHOT_CAP_FILE"
chmod 000 "$SKILLTREE_SCREENSHOT_CAP_FILE"
set +e
bash "$cap" >/dev/null 2>"$tmp/err"
code=$?
set -e
chmod 644 "$SKILLTREE_SCREENSHOT_CAP_FILE"
if [[ $code -eq 0 ]] || ! grep -q 'unreadable' "$tmp/err"; then
  echo "unreadable counter was not refused" >&2
  cat "$tmp/err" >&2
  exit 1
fi
stored=$(tr -d '\n' < "$SKILLTREE_SCREENSHOT_CAP_FILE")
if [[ $stored != 2 ]]; then
  echo "unreadable counter was overwritten with '$stored'" >&2
  exit 1
fi

echo ok
