#!/usr/bin/env bash
# One-command targeted UI test for agents. Starts what is missing, runs once, prints a short result.
#   bash tools/skilltree-content/ui_test.sh '<test name regex>' ['<another regex>' ...]
#   bash tools/skilltree-content/ui_test.sh --verbose '<regex>'
#   bash tools/skilltree-content/ui_test.sh --all                 # full browser suite, longer timeout
#   bash tools/skilltree-content/ui_test.sh --list [pattern]   # filename and full test names
#   bash tools/skilltree-content/ui_test.sh --serve            # only make sure the server on :5000 is up
# Several regexes run in ONE browser launch (joined with |). The regex is case-insensitive.
# Targeted runs time out after 120s (SKILLTREE_UI_TEST_TIMEOUT). --all uses 600s
# (SKILLTREE_UI_TEST_ALL_TIMEOUT) and runs every test. Do not combine --all with a regex.
# A run that matches no test name exits 1. A timeout (exit 124) is final: do not rerun it by hand.
# Stdout is one PASS/FAIL line plus the log path. The raw runner output stays in that log.
# A non-zero exit also prints each failing test name and a short assertion/stack tail.
# --verbose also prints the result names and the first error lines.
# Screenshot slots are not taken here. Call screenshot_cap.sh before each capture;
# it refuses the 4th screenshot of the run.
# SKILLTREE_UI_TEST_CMD replaces the browser launch. Tests use it. Agents leave it unset.
set -u

summarize_ui_log() {
  # Print PASS/FAIL, the counts, and the log path. Raw text stays in the log.
  local log=$1 code=$2 verbose=$3
  local line passed failed
  line=$(awk '/=== Test Results ===/{p=1;next} /=== Per-test timing/{p=0} p && /^[0-9]+ passed, [0-9]+ failed$/ {print; exit}' "$log")
  if [[ -z $line ]]; then
    echo "FAIL (no results)"
  else
    passed=${line%% *}
    failed=$(awk '{print $3}' <<<"$line")
    if [[ $code -eq 0 && $failed -eq 0 && $passed -gt 0 ]]; then
      echo "PASS $line"
    else
      echo "FAIL $line"
    fi
  fi
  echo "log: $log"
  if [[ $code -ne 0 ]]; then
    print_failure_tail "$log" "$code"
  fi
  if [[ $verbose -eq 1 ]]; then
    awk '/=== Test Results ===/{p=1;next} /=== Per-test timing/{p=0} p&&NF' "$log"
  fi
}

print_failure_tail() {
  # Concise failing names plus a short assertion/stack tail. Full text stays in the log.
  local log=$1 code=$2
  echo "--- failed tests ---"
  awk '/=== Test Results ===/{p=1;next} /=== Per-test timing/{p=0} p && /^✗ / {print}' "$log"
  echo "--- assertion/stack tail (exit $code) ---"
  if awk 'BEGIN{found=0} /=== Test Results ===/{found=1} END{exit found?0:1}' "$log"; then
    awk 'BEGIN{p=1} /=== Test Results ===/{p=0} p' "$log" | tail -n 20
  else
    tail -n 20 "$log"
  fi
}

no_tests_matched() {
  # True when the runner exited 0 but counted zero passing tests.
  # A non-zero runner exit is a real failure, not this case.
  local log=$1 code=$2
  [[ $code -eq 0 ]] || return 1
  if awk '/=== Test Results ===/{p=1;next} /=== Per-test timing/{p=0} p && /^[0-9]+ passed, [0-9]+ failed$/ { if (($1 + 0) > 0) ok = 1 } END { exit ok ? 0 : 1 }' "$log"; then
    return 1
  fi
  return 0
}

main() {
  local root tests port url log verbose pattern code run_all timeout_s
  root=$(cd "$(dirname "$0")/../.." && pwd)
  tests="$root/public/skilltree/tests"
  port=${SKILLTREE_PORT:-5000}
  url="http://127.0.0.1:$port/skilltree/"
  log=${SKILLTREE_UI_TEST_LOG:-${TMPDIR:-/tmp}/skilltree-ui-test.log}
  verbose=0
  run_all=0
  local args=()
  local arg
  for arg in "$@"; do
    if [[ $arg == --verbose ]]; then
      verbose=1
    elif [[ $arg == --all ]]; then
      run_all=1
    else
      args+=("$arg")
    fi
  done
  if [[ ${#args[@]} -eq 0 ]]; then
    set --
  else
    set -- "${args[@]}"
  fi

  if [[ ${1:-} == --list ]]; then
    # Names live in the feature files. Read them in the order test.js loads
    # each file. Print the filename and the full untruncated test name.
    local listed=()
    local file base names name
    while IFS= read -r file; do
      listed+=("$tests/$file")
    done < <(sed -n "s/^const [A-Za-z0-9_]* = require('\\.\\/\\(.*\\.test\\.js\\)');/\\1/p" "$tests/test.js")
    # One file at a time. rg reorders parallel inputs.
    for file in "${listed[@]}"; do
      base=$(basename "$file")
      names=$(rg -o --no-filename --no-line-number "await test\\(['\"\`][^'\"\`]*(${2:-})[^'\"\`]*" "$file" || true)
      [[ -n $names ]] || continue
      while IFS= read -r name; do
        [[ -n $name ]] || continue
        name=${name#await test\(}
        name=${name#\'}
        name=${name#\"}
        name=${name#\`}
        printf '%s\t%s\n' "$base" "$name"
      done <<<"$names"
    done
    exit 0
  fi

  # Test seam: run a stand-in for `node test.js` and still emit the summary and log.
  if [[ -n ${SKILLTREE_UI_TEST_CMD:-} ]]; then
    if [[ $run_all -eq 1 && $# -gt 0 ]]; then
      echo "usage: ui_test.sh --all does not take a test-name regex" >&2
      exit 2
    fi
    bash -c "$SKILLTREE_UI_TEST_CMD" >"$log" 2>&1
    code=$?
    summarize_ui_log "$log" "$code" "$verbose"
    if no_tests_matched "$log" "$code"; then
      echo "ui_test: no test name matched (fixture command)" >&2
      exit 1
    fi
    exit $code
  fi

  if [[ ${1:-} != --serve ]]; then
    if [[ $run_all -eq 1 ]]; then
      [[ $# -eq 0 ]] || { echo "usage: ui_test.sh --all does not take a test-name regex" >&2; exit 2; }
    else
      [[ $# -ge 1 ]] || { echo "usage: ui_test.sh [--verbose] '<regex>' [...] | --all | --list [pattern] | --serve" >&2; exit 2; }
    fi
  fi

  if [[ ! -d $tests/node_modules/puppeteer-core ]]; then
    npm install --prefix "$tests" --no-audit --no-fund --silent >/dev/null 2>&1 \
      || { echo "ui_test: npm install failed in public/skilltree/tests" >&2; exit 2; }
  fi
  local chrome=${SKILLTREE_CHROME:-/usr/bin/google-chrome}
  [[ -x $chrome ]] || { echo "ui_test: $chrome missing (harness.js launches /usr/bin/google-chrome)" >&2; exit 2; }

  if ! curl -fs -o /dev/null "$url"; then
    setsid nohup python3 -m http.server "$port" --bind 127.0.0.1 --directory "$root/public" >"${TMPDIR:-/tmp}/skilltree-server.log" 2>&1 &
    for _ in $(seq 1 25); do curl -fs -o /dev/null "$url" && break; sleep 0.2; done
    curl -fs -o /dev/null "$url" || { echo "ui_test: server did not come up on :$port" >&2; exit 2; }
  fi
  [[ ${1:-} == --serve ]] && { echo "server up: $url"; exit 0; }

  if [[ $run_all -eq 1 ]]; then
    timeout_s=${SKILLTREE_UI_TEST_ALL_TIMEOUT:-600}
    pattern=""
  else
    timeout_s=${SKILLTREE_UI_TEST_TIMEOUT:-120}
    pattern=$(IFS='|'; echo "$*")
  fi
  cd "$tests"
  if [[ $run_all -eq 1 ]]; then
    SKILLTREE_URL=$url timeout "$timeout_s" node test.js >"$log" 2>&1
  else
    SKILLTREE_URL=$url SKILLTREE_GREP=$pattern timeout "$timeout_s" node test.js >"$log" 2>&1
  fi
  code=$?
  summarize_ui_log "$log" "$code" "$verbose"
  # test.js exits 0 when SKILLTREE_GREP matches nothing (0 passed, 0 failed).
  if no_tests_matched "$log" "$code"; then
    echo "ui_test: no test name matched /$pattern/ (0 passed, 0 failed)" >&2
    exit 1
  fi
  exit $code
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  main "$@"
fi
