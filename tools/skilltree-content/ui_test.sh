#!/usr/bin/env bash
# One-command targeted UI test for agents. Starts what is missing, runs once, prints a short result.
#   bash tools/skilltree-content/ui_test.sh '<test name regex>' ['<another regex>' ...]
#   bash tools/skilltree-content/ui_test.sh --list [pattern]   # test names, capped at 40 lines
#   bash tools/skilltree-content/ui_test.sh --serve            # only make sure the server on :5000 is up
# Several regexes run in ONE browser launch (joined with |). The regex is case-insensitive.
# A run that matches no test name exits 1. A timeout (exit 124) is final: do not rerun it by hand.
set -u
root=$(cd "$(dirname "$0")/../.." && pwd)
tests="$root/public/skilltree/tests"
port=${SKILLTREE_PORT:-5000}
url="http://127.0.0.1:$port/skilltree/"
log=${TMPDIR:-/tmp}/skilltree-ui-test.log

if [[ ${1:-} == --list ]]; then
  rg -o --no-filename --no-line-number --max-columns 200 "await test\\(['\"\`][^'\"\`]*${2:-}[^'\"\`]*" "$tests/test.js" \
    | sed -E "s/^await test\\(['\"\`]//" | head -n 40
  exit 0
fi

if [[ ! -d $tests/node_modules/puppeteer-core ]]; then
  npm install --prefix "$tests" --no-audit --no-fund --silent >/dev/null 2>&1 \
    || { echo "ui_test: npm install failed in public/skilltree/tests" >&2; exit 2; }
fi
[[ -x /usr/bin/google-chrome ]] || { echo "ui_test: /usr/bin/google-chrome missing (test.js hard-codes it)" >&2; exit 2; }

if ! curl -fs -o /dev/null "$url"; then
  setsid nohup python3 -m http.server "$port" --bind 127.0.0.1 --directory "$root/public" >"${TMPDIR:-/tmp}/skilltree-server.log" 2>&1 &
  for _ in $(seq 1 25); do curl -fs -o /dev/null "$url" && break; sleep 0.2; done
  curl -fs -o /dev/null "$url" || { echo "ui_test: server did not come up on :$port" >&2; exit 2; }
fi
[[ ${1:-} == --serve ]] && { echo "server up: $url"; exit 0; }

[[ $# -ge 1 ]] || { echo "usage: ui_test.sh '<regex>' [...] | --list [pattern] | --serve" >&2; exit 2; }
pattern=$(IFS='|'; echo "$*")
cd "$tests"
SKILLTREE_URL=$url SKILLTREE_GREP=$pattern timeout 120 node test.js >"$log" 2>&1
code=$?
# Summary only: result lines, then the first assertion text on failure.
awk '/=== Test Results ===/{p=1;next} /=== Per-test timing/{p=0} p&&NF' "$log"
if [[ $code -ne 0 ]]; then
  echo "--- exit $code; first error lines (full log: $log) ---"
  rg -m 3 -A 7 --max-columns 200 'AssertionError|TypeError|ReferenceError|TimeoutError|PAGEERR' "$log" || tail -n 15 "$log"
fi
# test.js exits 0 when SKILLTREE_GREP matches nothing (0 passed, 0 failed).
if [[ $code -eq 0 ]] && ! awk '/=== Test Results ===/{p=1;next} /=== Per-test timing/{p=0} p && /^[0-9]+ passed, [0-9]+ failed$/ { if (($1 + 0) > 0) ok = 1 } END { exit ok ? 0 : 1 }' "$log"; then
  echo "ui_test: no test name matched /$pattern/ (0 passed, 0 failed)" >&2
  exit 1
fi
exit $code
