#!/usr/bin/env bash
# find.sh refuses an unscoped search and generated trees, and caps match lines.
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
findsh="$root/tools/skilltree-content/find.sh"
cd "$root"

err=$(mktemp)
trap 'rm -f "$err"' EXIT

set +e
bash "$findsh" 'anything' >"$err" 2>&1
code=$?
set -e
if [[ $code -ne 2 ]] || ! grep -q 'whole-repo' "$err"; then
  echo "unscoped search was not refused (code=$code)" >&2
  cat "$err" >&2
  exit 1
fi

set +e
bash "$findsh" 'anything' . >"$err" 2>&1
code=$?
set -e
if [[ $code -ne 2 ]] || ! grep -q 'whole-repo' "$err"; then
  echo "repo-root search was not refused (code=$code)" >&2
  cat "$err" >&2
  exit 1
fi

for generated in public/skilltree/banks public/skilltree/explainers public/skilltree/banks/bode.json; do
  set +e
  bash "$findsh" 'anything' "$generated" >"$err" 2>&1
  code=$?
  set -e
  if [[ $code -ne 2 ]] || ! grep -q 'allow-wide' "$err"; then
    echo "generated path $generated was not refused (code=$code)" >&2
    cat "$err" >&2
    exit 1
  fi
done

set +e
out=$(bash "$findsh" 'refusing a whole-repo' tools/skilltree-content 2>"$err")
code=$?
set -e
if [[ $code -ne 0 ]] || ! grep -q 'find.sh' <<<"$out"; then
  echo "scoped search failed code=$code" >&2
  echo "$out" >&2
  cat "$err" >&2
  exit 1
fi
if grep -q 'showing 40 of' <<<"$out"; then
  echo "a single-file phrase was truncated" >&2
  exit 1
fi

# A second call is independent and returns the same kind of result.
set +e
out2=$(bash "$findsh" 'refusing a whole-repo' tools/skilltree-content 2>"$err")
code=$?
set -e
if [[ $code -ne 0 || "$out" != "$out2" ]]; then
  echo "second scoped search differed" >&2
  exit 1
fi

set +e
wide=$(bash "$findsh" 'def ' tools/skilltree-content 2>"$err")
code=$?
set -e
if [[ $code -ne 0 ]]; then
  echo "wide-but-scoped search failed code=$code" >&2
  cat "$err" >&2
  exit 1
fi
notice=$(printf '%s\n' "$wide" | grep 'showing 40 of' || true)
if [[ -z $notice ]]; then
  echo "expected a truncation notice" >&2
  echo "$wide" | head >&2
  exit 1
fi
total=${notice#*showing 40 of }
total=${total%% *}
if [[ $total -le 40 ]]; then
  echo "total $total was not above the cap" >&2
  exit 1
fi
# The notice is the extra line, so the payload is 41 lines when every match fits one line.
body_lines=$(printf '%s\n' "$wide" | grep -cv 'showing 40 of' || true)
if [[ $body_lines -ne 40 ]]; then
  echo "expected 40 match lines, got $body_lines" >&2
  exit 1
fi

if [[ -d public/skilltree/banks ]]; then
  set +e
  bash "$findsh" --allow-wide '___no_such_token_zz___' public/skilltree/banks >"$err" 2>&1
  code=$?
  set -e
  if [[ $code -ne 0 ]]; then
    echo "allow-wide on banks failed code=$code" >&2
    cat "$err" >&2
    exit 1
  fi
fi

if [[ -d public/skilltree/tests/node_modules ]]; then
  set +e
  out=$(bash "$findsh" 'export class WebWorker extends' public/skilltree 2>"$err")
  code=$?
  set -e
  if [[ $code -ne 0 ]]; then
    echo "node_modules exclusion search failed code=$code" >&2
    exit 1
  fi
  if grep -q node_modules <<<"$out"; then
    echo "node_modules leaked into find.sh output" >&2
    exit 1
  fi
fi

echo ok
