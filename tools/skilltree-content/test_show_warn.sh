#!/usr/bin/env bash
# show.sh warns on stderr above 150 lines and stays quiet at or below that.
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
show="$root/tools/skilltree-content/show.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

python3 - "$tmp/sample.js" <<'PY'
import sys
path = sys.argv[1]
def render(name, body_lines):
    # body_lines is the number of lines inside the braces. Total printed
    # lines are the signature, the body, and the closing brace.
    lines = [f"function {name}() {{"]
    lines.extend(f"  var x{i} = {i};" for i in range(body_lines))
    lines.append("}")
    return lines
parts = []
parts.extend(render("quiet", 8))  # 10 lines
parts.append("")
parts.extend(render("edge", 148))  # 150 lines
parts.append("")
parts.extend(render("wide", 149))  # 151 lines
open(path, "w", encoding="utf-8").write("\n".join(parts) + "\n")
PY

check_quiet() {
  local name=$1
  set +e
  out=$(bash "$show" "$tmp/sample.js" "$name" 400 2>"$tmp/err")
  code=$?
  set -e
  if [[ $code -ne 0 ]]; then
    echo "$name exited $code" >&2
    cat "$tmp/err" >&2
    exit 1
  fi
  if [[ -s $tmp/err ]]; then
    echo "$name warned unexpectedly" >&2
    cat "$tmp/err" >&2
    exit 1
  fi
  if ! grep -q "function $name" <<<"$out"; then
    echo "$name missing from stdout" >&2
    exit 1
  fi
}

check_quiet quiet
check_quiet edge

set +e
out=$(bash "$show" "$tmp/sample.js" wide 400 2>"$tmp/err")
code=$?
set -e
if [[ $code -ne 0 ]]; then
  echo "wide exited $code" >&2
  exit 1
fi
if ! grep -q 'warning: read 151 lines' "$tmp/err"; then
  echo "expected a 151-line warning" >&2
  cat "$tmp/err" >&2
  exit 1
fi
if ! grep -q 'narrower symbol' "$tmp/err"; then
  echo "warning did not suggest a narrower read" >&2
  exit 1
fi
if grep -q 'warning:' <<<"$out"; then
  echo "warning leaked onto stdout" >&2
  exit 1
fi
if ! grep -q 'function wide' <<<"$out"; then
  echo "wide body missing" >&2
  exit 1
fi

set +e
bash "$show" "$tmp/sample.js" missing 40 >"$tmp/out" 2>"$tmp/err"
code=$?
set -e
if [[ $code -eq 0 ]]; then
  echo "missing symbol exited 0" >&2
  exit 1
fi
if ! grep -q 'no declaration' "$tmp/err"; then
  echo "missing symbol had no error" >&2
  exit 1
fi

echo ok
