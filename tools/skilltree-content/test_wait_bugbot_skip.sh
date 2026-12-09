#!/usr/bin/env bash
# SKIPPED-CLEAN when this head's Bugbot run was skipped because no file
# changed since the last review, and that review succeeded. Mocks gh.
set -eu

root=$(cd "$(dirname "$0")/../.." && pwd)
tmpdir=$(mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT
mkdir -p "$tmpdir/bin"
export GH_LOG="$tmpdir/gh.log"

cat > "$tmpdir/bin/gh" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "${GH_LOG}"
args="$*"
if [[ $args == *check-runs* && $args == *PREVSHA* ]]; then
  cat <<'JSON'
{"check_runs":[{"name":"Cursor Bugbot","status":"completed","conclusion":"success","started_at":"2026-01-01T00:00:00Z","output":{"title":"Bugbot","summary":"No issues found"}}]}
JSON
  exit 0
fi
if [[ $args == *check-runs* && $args == *HEADSHA* ]]; then
  cat <<'JSON'
{"check_runs":[{"name":"Cursor Bugbot","status":"completed","conclusion":"skipped","started_at":"2026-01-02T00:00:00Z","output":{"title":"Bugbot skipped","summary":"No file changed since the last review."}}]}
JSON
  exit 0
fi
if [[ $args == *"/pulls/51/commits"* ]]; then
  printf '%s\n' PREVSHA HEADSHA
  exit 0
fi
if [[ $args == *commits/HEADSHA* ]]; then
  printf '%s\n' "2026-01-02T00:00:00Z"
  exit 0
fi
echo "unexpected gh: $args" >&2
exit 1
EOF
chmod +x "$tmpdir/bin/gh"

set +e
out=$(PATH="$tmpdir/bin:$PATH" bash "$root/tools/skilltree-content/wait_bugbot.sh" HEADSHA 51 2>"$tmpdir/err")
code=$?
set -e
if [[ $code -ne 0 || "$out" != "SKIPPED-CLEAN" ]]; then
  echo "fail code=$code out=$out" >&2
  echo "--- gh log ---" >&2
  cat "$GH_LOG" >&2 || true
  echo "--- stderr ---" >&2
  cat "$tmpdir/err" >&2 || true
  exit 1
fi
echo ok
