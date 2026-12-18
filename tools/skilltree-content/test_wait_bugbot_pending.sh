#!/usr/bin/env bash
# in_progress keeps waiting past 180s. A kill while it is still running prints WAIT.
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
script="$root/tools/skilltree-content/wait_bugbot.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin"
export CLOCK="$tmp/clock"
export GH_LOG="$tmp/gh.log"
export POLL_LOG="$tmp/polls"
export TMPDIR="$tmp"
START=1700000000
echo "$START" > "$CLOCK"

cat > "$tmp/bin/date" <<'EOF'
#!/usr/bin/env bash
if [[ ${1:-} == +%s ]]; then
  cat "$CLOCK"
  exit 0
fi
exec /usr/bin/date "$@"
EOF

cat > "$tmp/bin/sleep" <<'EOF'
#!/usr/bin/env bash
python3 - "$CLOCK" "${1:-0}" <<'PY'
import sys
path, step = sys.argv[1], int(float(sys.argv[2]))
cur = int(open(path, encoding="utf-8").read().strip() or "0")
open(path, "w", encoding="utf-8").write(str(cur + step))
PY
EOF

cat > "$tmp/bin/gh" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$GH_LOG"
args="$*"
if [[ $args == *check-runs* ]]; then
  clock=$(cat "$CLOCK")
  echo "$clock" >> "$POLL_LOG"
  if [[ ${EMPTY:-} == 1 ]]; then
    exit 0
  fi
  if [[ -n ${SUCCESS_AT:-} && $clock -ge $SUCCESS_AT ]]; then
    cat <<'JSON'
{"check_runs":[{"name":"Cursor Bugbot","status":"completed","conclusion":"success","started_at":"2026-01-02T00:00:00Z","output":{"title":"Bugbot","summary":"No issues found"}}]}
JSON
    exit 0
  fi
  cat <<'JSON'
{"check_runs":[{"name":"Cursor Bugbot","status":"in_progress","conclusion":null,"started_at":"2026-01-02T00:00:00Z","output":{"title":"Bugbot","summary":"still running"}}]}
JSON
  exit 0
fi
if [[ $args == *"/pulls/"*"/commits"* ]]; then
  printf '%s\n' HEADSHA
  exit 0
fi
if [[ $args == *"/commits/"* ]]; then
  printf '%s\n' "2026-01-02T00:00:00Z"
  exit 0
fi
printf '%s\n' "[]"
exit 0
EOF
chmod +x "$tmp/bin/date" "$tmp/bin/sleep" "$tmp/bin/gh"

max_poll() {
  if [[ ! -s $POLL_LOG ]]; then
    echo 0
    return
  fi
  sort -n "$POLL_LOG" | tail -n 1
}

echo "$START" > "$CLOCK"
: > "$GH_LOG"
: > "$POLL_LOG"
unset SUCCESS_AT EMPTY
set +e
out=$(PATH="$tmp/bin:$PATH" BUGBOT_WAIT_SECONDS=400 BUGBOT_POLL_SECONDS=30 \
  bash "$script" HEADSHA 7 2>"$tmp/err")
code=$?
set -e
if [[ $code -ne 2 || "$out" != "TIMEOUT" ]]; then
  echo "in_progress timeout failed code=$code out=$out" >&2
  cat "$tmp/err" >&2
  exit 1
fi
highest=$(max_poll)
if [[ $highest -lt $((START + 360)) ]]; then
  echo "stopped before the real deadline (highest poll $highest)" >&2
  cat "$POLL_LOG" >&2
  exit 1
fi
if ! grep -q 'TIMEOUT last=in_progress' "$tmp/err"; then
  echo "timeout summary missing" >&2
  cat "$tmp/err" >&2
  exit 1
fi
if ! grep -q '^log: ' "$tmp/err"; then
  echo "log path missing" >&2
  cat "$tmp/err" >&2
  exit 1
fi
log=$(sed -n 's/^log: //p' "$tmp/err" | head -n 1)
if [[ ! -s $log ]] || ! grep -q 'in_progress' "$log"; then
  echo "poll log missing in_progress" >&2
  exit 1
fi

echo "$START" > "$CLOCK"
: > "$GH_LOG"
: > "$POLL_LOG"
export SUCCESS_AT=$((START + 210))
set +e
out=$(PATH="$tmp/bin:$PATH" BUGBOT_WAIT_SECONDS=400 BUGBOT_POLL_SECONDS=30 \
  bash "$script" HEADSHA 7 2>"$tmp/err")
code=$?
set -e
unset SUCCESS_AT
if [[ $code -ne 0 || "$out" != "CLEAN" ]]; then
  echo "late success failed code=$code out=$out" >&2
  cat "$tmp/err" >&2
  cat "$POLL_LOG" >&2
  exit 1
fi
highest=$(max_poll)
if [[ $highest -lt $((START + 180)) ]]; then
  echo "completed before 180s (highest poll $highest)" >&2
  exit 1
fi
if ! grep -q '^log: ' "$tmp/err"; then
  echo "success path hid the log path" >&2
  exit 1
fi

echo "$START" > "$CLOCK"
: > "$POLL_LOG"
export EMPTY=1
set +e
out=$(PATH="$tmp/bin:$PATH" BUGBOT_WAIT_SECONDS=40 BUGBOT_POLL_SECONDS=20 \
  bash "$script" HEADSHA 7 2>"$tmp/err")
code=$?
set -e
unset EMPTY
if [[ $code -ne 2 || "$out" != "TIMEOUT" || -z $out ]]; then
  echo "empty payload exited code=$code out='$out'" >&2
  cat "$tmp/err" >&2
  exit 1
fi

# Two waits on the same sha keep separate logs. The second start must not
# truncate the first process's transcript.
echo "$START" > "$CLOCK"
: > "$POLL_LOG"
export SUCCESS_AT=$START
set +e
PATH="$tmp/bin:$PATH" BUGBOT_WAIT_SECONDS=60 BUGBOT_POLL_SECONDS=30 \
  bash "$script" HEADSHA 7 >"$tmp/out-a" 2>"$tmp/err-a"
code_a=$?
PATH="$tmp/bin:$PATH" BUGBOT_WAIT_SECONDS=60 BUGBOT_POLL_SECONDS=30 \
  bash "$script" HEADSHA 7 >"$tmp/out-b" 2>"$tmp/err-b"
code_b=$?
set -e
unset SUCCESS_AT
log_a=$(sed -n 's/^log: //p' "$tmp/err-a")
log_b=$(sed -n 's/^log: //p' "$tmp/err-b")
if [[ $code_a -ne 0 || $code_b -ne 0 || -z $log_a || $log_a == "$log_b" ]]; then
  echo "two waits did not keep separate logs (codes $code_a $code_b paths '$log_a' '$log_b')" >&2
  exit 1
fi
if ! grep -q 'CLEAN' "$log_a" || ! grep -q 'CLEAN' "$log_b"; then
  echo "a second wait truncated the first log" >&2
  echo "log a: $log_a" >&2
  echo "log b: $log_b" >&2
  exit 1
fi

# A signal while the check is in progress must not exit with empty stdout.
cat > "$tmp/bin/gh" <<'EOF'
#!/usr/bin/env bash
args="$*"
if [[ $args == *check-runs* ]]; then
  cat <<'JSON'
{"check_runs":[{"name":"Cursor Bugbot","status":"in_progress","conclusion":null,"started_at":"2026-01-02T00:00:00Z","output":{"title":"Bugbot","summary":""}}]}
JSON
  exit 0
fi
if [[ $args == *"/commits/"* ]]; then
  printf '%s\n' "2026-01-02T00:00:00Z"
  exit 0
fi
printf '%s\n' "[]"
exit 0
EOF
mkdir -p "$tmp/live"
cp "$tmp/bin/gh" "$tmp/live/gh"
chmod +x "$tmp/live/gh"

python3 - "$script" "$tmp" <<'PY'
import os
import signal
import subprocess
import sys
import time

script, tmp = sys.argv[1], sys.argv[2]
env = os.environ.copy()
# Real date and sleep. The clock fakes would burn the whole deadline instantly.
env["PATH"] = os.path.join(tmp, "live") + os.pathsep + env.get("PATH", "")
env["TMPDIR"] = tmp
env.pop("SUCCESS_AT", None)
env.pop("EMPTY", None)
proc = subprocess.Popen(
    ["bash", script, "HEADSHA", "9"],
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
    env=env,
    start_new_session=True,
)
time.sleep(1.0)
os.killpg(proc.pid, signal.SIGTERM)
try:
    out, err = proc.communicate(timeout=5)
except subprocess.TimeoutExpired:
    os.killpg(proc.pid, signal.SIGKILL)
    proc.communicate()
    raise SystemExit("wait_bugbot ignored TERM")
text = out.decode()
if proc.returncode == 0 or not text.strip():
    raise SystemExit(f"empty or success on kill code={proc.returncode} out={text!r} err={err.decode()!r}")
if text.strip() != "WAIT last=in_progress":
    raise SystemExit(f"unexpected kill status {text!r} err={err.decode()!r}")
PY

echo ok
