#!/usr/bin/env bash
# ui_test.sh prints a one-line summary and leaves the raw runner output in a log.
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
ui="$root/tools/skilltree-content/ui_test.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export SKILLTREE_UI_TEST_LOG="$tmp/ui.log"

export SKILLTREE_UI_TEST_CMD='printf "%s\n" "=== Test Results ===" "alpha" "1 passed, 0 failed" "=== Per-test timing ===" "SECRET_FULL_LOG"'
set +e
out=$(bash "$ui")
code=$?
set -e
if [[ $code -ne 0 ]]; then
  echo "pass summary exited $code" >&2
  echo "$out" >&2
  exit 1
fi
if [[ "$out" != $'PASS 1 passed, 0 failed\nlog: '"$tmp/ui.log" ]]; then
  echo "unexpected pass summary:" >&2
  printf '%s\n' "$out" >&2
  exit 1
fi
if grep -q SECRET_FULL_LOG <<<"$out"; then
  echo "raw log leaked into stdout" >&2
  exit 1
fi
if ! grep -q SECRET_FULL_LOG "$tmp/ui.log"; then
  echo "log file missing the raw output" >&2
  exit 1
fi

export SKILLTREE_UI_TEST_CMD='printf "%s\n" "AssertionError: expected 1 to equal 2" "    at Context.<anonymous> (ginkgo-core.test.js:12:5)" "=== Test Results ===" "✗ beta :: expected 1 to equal 2" "0 passed, 1 failed" "=== Per-test timing ===" "SECRET_FAIL_LOG"; exit 1'
set +e
out=$(bash "$ui")
code=$?
set -e
if [[ $code -ne 1 ]]; then
  echo "fail summary exited $code" >&2
  exit 1
fi
first=$(printf '%s\n' "$out" | head -n 1)
if [[ $first != "FAIL 0 passed, 1 failed" ]]; then
  echo "unexpected fail line: $first" >&2
  exit 1
fi
if ! grep -q '✗ beta :: expected 1 to equal 2' <<<"$out"; then
  echo "failure summary missing the failing test name" >&2
  printf '%s\n' "$out" >&2
  exit 1
fi
if ! grep -q 'AssertionError: expected 1 to equal 2' <<<"$out"; then
  echo "failure summary missing the assertion tail" >&2
  printf '%s\n' "$out" >&2
  exit 1
fi
if grep -q SECRET_FAIL_LOG <<<"$out"; then
  echo "failure raw log leaked into stdout" >&2
  exit 1
fi
if ! grep -q SECRET_FAIL_LOG "$tmp/ui.log"; then
  echo "failure log missing" >&2
  exit 1
fi

listed=$(bash "$ui" --list 'ginkgo editor loads the seed tree')
if ! grep -q $'ginkgo-editor.test.js\tginkgo editor loads the seed tree' <<<"$listed"; then
  echo "--list missing filename or full test name" >&2
  printf '%s\n' "$listed" >&2
  exit 1
fi
long=$(bash "$ui" --list 'phase 6 empty query lists courses with exam buttons and university filter')
if ! grep -q $'ginkgo-search.test.js\tginkgo phase 6 empty query lists courses with exam buttons and university filter' <<<"$long"; then
  echo "--list truncated a long test name" >&2
  printf '%s\n' "$long" >&2
  exit 1
fi

export SKILLTREE_UI_TEST_CMD='printf "%s\n" "=== Test Results ===" "alpha" "1 passed, 0 failed" "=== Per-test timing ===" "SECRET_VERBOSE"'
set +e
out=$(bash "$ui" --verbose)
code=$?
set -e
if [[ $code -ne 0 ]] || ! grep -q '^PASS ' <<<"$out" || ! grep -q '^alpha$' <<<"$out"; then
  echo "verbose summary missing the result name" >&2
  printf '%s\n' "$out" >&2
  exit 1
fi
if grep -q SECRET_VERBOSE <<<"$out"; then
  echo "verbose printed past the result block" >&2
  exit 1
fi

export SKILLTREE_UI_TEST_CMD='printf "%s\n" "=== Test Results ===" "0 passed, 0 failed" "=== Per-test timing ==="'
set +e
out=$(bash "$ui" 2>"$tmp/err")
code=$?
set -e
if [[ $code -ne 1 ]] || ! grep -q 'no test name matched' "$tmp/err"; then
  echo "zero-pass run was not rejected (code=$code)" >&2
  cat "$tmp/err" >&2
  exit 1
fi
if ! grep -q '^FAIL ' <<<"$out" || ! grep -q '^log: ' <<<"$out"; then
  echo "zero-pass run hid the summary" >&2
  printf '%s\n' "$out" >&2
  exit 1
fi

export SKILLTREE_UI_TEST_CMD='printf "%s\n" "=== Test Results ===" "full-suite" "3 passed, 0 failed" "=== Per-test timing ===" "SECRET_ALL_LOG"'
set +e
out=$(bash "$ui" --all)
code=$?
set -e
if [[ $code -ne 0 ]]; then
  echo "--all summary exited $code" >&2
  echo "$out" >&2
  exit 1
fi
if [[ "$out" != $'PASS 3 passed, 0 failed\nlog: '"$tmp/ui.log" ]]; then
  echo "unexpected --all summary:" >&2
  printf '%s\n' "$out" >&2
  exit 1
fi
if grep -q SECRET_ALL_LOG <<<"$out"; then
  echo "--all raw log leaked into stdout" >&2
  exit 1
fi

set +e
out=$(bash "$ui" --all --verbose)
code=$?
set -e
if [[ $code -ne 0 ]] || ! grep -q '^PASS ' <<<"$out" || ! grep -q '^full-suite$' <<<"$out"; then
  echo "--all --verbose summary missing the result name" >&2
  printf '%s\n' "$out" >&2
  exit 1
fi

set +e
bash "$ui" --all 'ginkgo editor' >"$tmp/all-regex.out" 2>"$tmp/all-regex.err"
code=$?
set -e
if [[ $code -ne 2 ]] || ! grep -q 'does not take a test-name regex' "$tmp/all-regex.err"; then
  echo "--all with a regex was not rejected (code=$code)" >&2
  cat "$tmp/all-regex.err" >&2
  exit 1
fi

# Targeted runs still require a regex when the fixture command is unset.
unset SKILLTREE_UI_TEST_CMD
set +e
bash "$ui" >"$tmp/usage.out" 2>"$tmp/usage.err"
code=$?
set -e
if [[ $code -ne 2 ]] || ! grep -q 'usage:' "$tmp/usage.err"; then
  echo "missing regex was not a usage error (code=$code)" >&2
  cat "$tmp/usage.err" >&2
  exit 1
fi

echo ok
