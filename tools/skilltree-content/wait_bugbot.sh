#!/usr/bin/env bash
# Block until the Cursor Bugbot check on <sha> completes.
# Stdout is one line: CLEAN, FINDINGS ..., SKIPPED, SKIPPED-CLEAN, TIMEOUT,
# TOO_LARGE <comment>, or WAIT last=<status> if the script is killed while the
# check is still queued or in progress. A still-running check never exits 0
# with empty stdout. Stderr prints the log path; each poll is appended there.
# Exit 0 clean, skipped, or skipped-clean, 1 findings, 2 timeout, kill, or bad usage,
# 3 too large (issue comment BUGBOT_TOO_LARGE_TO_REVIEW at or after the head commit).
# SKIPPED-CLEAN: this head was skipped because no file changed since the last
# review, and that review's Bugbot result was success.
# BUGBOT_WAIT_SECONDS (default 1800) is the deadline. BUGBOT_POLL_SECONDS
# (default 30) is the gap between polls. queued / in_progress / pending keep waiting.
set -eu

if [[ $# -lt 1 || $# -gt 2 || -z ${1:-} ]]; then
  echo "usage: wait_bugbot.sh <sha> [pr-number]" >&2
  exit 2
fi
sha=$1
pr=${2:-}
if [[ -n $pr && ! $pr =~ ^[0-9]+$ ]]; then
  echo "usage: wait_bugbot.sh <sha> [pr-number]" >&2
  exit 2
fi
if [[ -z $pr ]]; then
  echo "warning: too-large detection needs the pr number" >&2
fi

repo=isaacElytraflight/elytraflight-website
wait_seconds=${BUGBOT_WAIT_SECONDS:-1800}
poll_seconds=${BUGBOT_POLL_SECONDS:-30}
if ! [[ $wait_seconds =~ ^[0-9]+$ && $poll_seconds =~ ^[0-9]+$ ]]; then
  echo "wait_bugbot: BUGBOT_WAIT_SECONDS and BUGBOT_POLL_SECONDS must be integers" >&2
  exit 2
fi
if (( wait_seconds < 1 )); then
  wait_seconds=1
fi
if (( poll_seconds < 1 )); then
  poll_seconds=1
fi
safe_sha=${sha//[^A-Za-z0-9._-]/_}
# The pid keeps two waits on the same sha from truncating one shared log.
log=${TMPDIR:-/tmp}/skilltree-wait-bugbot-${safe_sha}.$$.log
: > "$log"
echo "log: $log" >&2

# printed stays 0 until a final stdout line is emitted. A kill or a crash
# while Bugbot is still running then prints WAIT instead of exiting empty.
printed=0
last_status=pending
sleep_pid=
on_exit() {
  local code=$?
  if [[ $printed -eq 0 ]]; then
    printf '%s\n' "WAIT last=${last_status}"
    if [[ $code -eq 0 ]]; then
      exit 2
    fi
  fi
}
finish() {
  printf '%s\n' "$1" >> "$log"
  printed=1
  printf '%s\n' "$1"
  exit "$2"
}
# TERM during `sleep` is deferred until sleep returns, so the sleeper is a
# child we can kill. The process-group signal from a tool timeout hits both.
trap on_exit EXIT
trap 'if [[ -n ${sleep_pid:-} ]]; then kill "$sleep_pid" 2>/dev/null || true; fi; exit 2' INT TERM
poll_sleep() {
  sleep "$1" &
  sleep_pid=$!
  wait "$sleep_pid" || true
  sleep_pid=
}
deadline=$(( $(date +%s) + wait_seconds ))

# stdin is the script. The check-run JSON is argv[2], because a heredoc
# would otherwise consume the pipe this function is fed.
classify() {
  python3 - "$sha" "$1" <<'PY'
import json
import sys

sha = sys.argv[1].lower()
raw = sys.argv[2].strip()
if not raw:
    print("WAIT")
    raise SystemExit
try:
    data = json.loads(raw)
except json.JSONDecodeError:
    print("WAIT")
    raise SystemExit
if not isinstance(data, dict) or "check_runs" not in data:
    print("WAIT")
    raise SystemExit
# A queued or in-progress run on this sha is not finished, even when an older
# run on the same sha already completed. Sorting by started_at alone hid that
# case: a re-run with a null started_at sorted behind the previous success.
PENDING_CONCLUSIONS = {"cancelled", "timed_out", "stale"}

def is_pending(run):
    status = (run.get("status") or "").lower()
    if status != "completed":
        return True
    conclusion = (run.get("conclusion") or "").lower()
    return conclusion == "" or conclusion in PENDING_CONCLUSIONS

runs = [run for run in data.get("check_runs") or [] if run.get("name") == "Cursor Bugbot"]
if not runs:
    # A readable payload with no Bugbot run. The head poll sleeps on this.
    # A history walk treats it as "this commit was not reviewed".
    print("NONE")
    raise SystemExit
pending = [run for run in runs if is_pending(run)]
if pending:
    def stamp(run):
        return run.get("started_at") or run.get("created_at") or ""
    pending.sort(key=stamp, reverse=True)
    status = (pending[0].get("status") or "pending").lower() or "pending"
    print("INCOMPLETE\t" + status)
    raise SystemExit
runs.sort(key=lambda run: run.get("started_at") or run.get("created_at") or "", reverse=True)
run = runs[0]
conclusion = (run.get("conclusion") or "").lower()
output = run.get("output") or {}
title = output.get("title") or ""
summary = output.get("summary") or ""
text_out = output.get("text") or ""
blob = (title + "\n" + summary).lower()
skip_blob = blob + "\n" + text_out.lower()

def flat(text, limit=None):
    text = text or ""
    if limit is not None:
        text = text[:limit]
    return " ".join(text.split())

def findings_line():
    print("FINDINGS\t" + flat(title) + "\t" + flat(summary, 500))

# GitHub's conclusion decides. A success run is CLEAN unless its own
# summary states a finding the repo refuses to merge: too large to review,
# or "potential issue". Loose words such as "found" and "issue" do not.
# A non-success conclusion is never CLEAN, even if the text says
# "no issues found".
explicit_finding = (
    "too large to review" in blob
    or "too big to review" in blob
    or "potential issue" in blob
)
if conclusion == "skipped":
    if "no file changed since the last review" in skip_blob:
        print("SKIPPED_NO_CHANGE")
    else:
        print("SKIPPED")
elif conclusion == "success" and not explicit_finding:
    print("CLEAN")
else:
    findings_line()
PY
}

comments_for_sha() {
  local tmp
  tmp=$(mktemp)
  if ! gh api --paginate "repos/${repo}/pulls/${pr}/comments?per_page=100" >"$tmp" 2>/dev/null; then
    rm -f "$tmp"
    printf '%s' "unavailable"
    return
  fi
  python3 - "$sha" "$tmp" <<'PY' || { rm -f "$tmp"; printf '%s' "unavailable"; return; }
import json
import sys

sha = sys.argv[1].lower()
raw = open(sys.argv[2], encoding="utf-8").read().strip()
if not raw:
    print("none")
    raise SystemExit
decoder = json.JSONDecoder()
items = []
blob = raw.lstrip()
parsed = False
while blob:
    blob = blob.lstrip()
    if not blob:
        break
    try:
        value, end = decoder.raw_decode(blob)
    except json.JSONDecodeError:
        parsed = False
        break
    parsed = True
    if isinstance(value, list):
        items.extend(value)
    elif isinstance(value, dict) and "message" in value and "commit_id" not in value:
        print("unavailable")
        raise SystemExit
    else:
        items.append(value)
    blob = blob[end:]
if not parsed:
    print("unavailable")
    raise SystemExit
parts = []
for comment in items:
    if not isinstance(comment, dict):
        continue
    # GitHub moves commit_id to the newest head when a comment still applies,
    # so older findings would look current. original_commit_id is where it was posted.
    commit = (comment.get("original_commit_id") or comment.get("commit_id") or "").lower()
    if not commit:
        continue
    same = commit == sha or (
        len(sha) >= 7 and (commit.startswith(sha) or sha.startswith(commit))
    )
    if not same:
        continue
    path = comment.get("path") or ""
    line = comment.get("line")
    if line is None:
        line = comment.get("original_line")
    loc = path if line is None else f"{path}:{line}"
    body = " ".join((comment.get("body") or "").split())
    if len(body) > 500:
        body = body[:500]
    login = ((comment.get("user") or {}).get("login") or "")
    parts.append(" ".join(bit for bit in (login, loc, body) if bit))
print(" || ".join(parts) if parts else "none")
PY
  rm -f "$tmp"
}

# Bugbot posts no check-run when a pull request is too large. The marker
# arrives as an issue comment. Prints the collapsed body, or nothing.
too_large_snippet() {
  local tmp
  tmp=$(mktemp)
  if ! gh api --paginate "repos/${repo}/issues/${pr}/comments?per_page=100" >"$tmp" 2>/dev/null; then
    rm -f "$tmp"
    return 0
  fi
  python3 - "$1" "$tmp" <<'PY' || { rm -f "$tmp"; return 0; }
import json
import sys
from datetime import datetime

since_raw = sys.argv[1].strip()
raw = open(sys.argv[2], encoding="utf-8").read().strip()
if not raw or not since_raw:
    raise SystemExit

def stamp(value):
    value = (value or "").strip()
    if not value:
        return None
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None

since = stamp(since_raw)
if since is None:
    raise SystemExit

decoder = json.JSONDecoder()
items = []
blob = raw.lstrip()
while blob:
    blob = blob.lstrip()
    if not blob:
        break
    try:
        value, end = decoder.raw_decode(blob)
    except json.JSONDecodeError:
        raise SystemExit
    if isinstance(value, list):
        items.extend(value)
    elif isinstance(value, dict):
        items.append(value)
    else:
        raise SystemExit
    blob = blob[end:]

def flat(text, limit=200):
    return " ".join((text or "").split())[:limit]

for comment in items:
    if not isinstance(comment, dict):
        continue
    body = comment.get("body") or ""
    if "BUGBOT_TOO_LARGE_TO_REVIEW" not in body:
        continue
    created = stamp(comment.get("created_at") or "")
    if created is None or created < since:
        continue
    print(flat(body))
    raise SystemExit
PY
  rm -f "$tmp"
}

committer_date=
if [[ -n $pr ]]; then
  committer_date=$(gh api "repos/${repo}/commits/${sha}" -q .commit.committer.date 2>/dev/null || true)
fi

# Exit 3 when a too-large comment is already on this head. Returns 1 otherwise.
emit_too_large() {
  [[ -n $pr ]] || return 1
  if [[ -z $committer_date ]]; then
    committer_date=$(gh api "repos/${repo}/commits/${sha}" -q .commit.committer.date 2>/dev/null || true)
  fi
  [[ -n $committer_date ]] || return 1
  local snippet
  snippet=$(too_large_snippet "$committer_date" || true)
  [[ -n $snippet ]] || return 1
  finish "TOO_LARGE $snippet" 3
}

same_sha() {
  local a b
  a=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')
  b=$(printf '%s' "$2" | tr '[:upper:]' '[:lower:]')
  if [[ $a == "$b" ]]; then
    return 0
  fi
  if (( ${#a} >= 7 && ${#b} >= 7 )); then
    if [[ $a == "$b"* || $b == "$a"* ]]; then
      return 0
    fi
  fi
  return 1
}

# 0 when the latest Bugbot review before this head finished as success.
# A commit with no Bugbot run, and a skip, are not reviews: keep walking.
# An in-progress, cancelled, timed-out, or stale run is the latest attempt
# and did not succeed, so stop. An unreadable check-run payload stops too.
# Do not walk past either to an older success.
last_review_clean() {
  [[ -n $pr ]] || return 1
  local list payload line kind c found i
  local -a shas=()
  list=$(gh api --paginate "repos/${repo}/pulls/${pr}/commits?per_page=100" --jq '.[].sha' 2>/dev/null || true)
  [[ -n $list ]] || return 1
  while IFS= read -r c; do
    [[ -n $c ]] && shas+=("$c")
  done <<<"$list"
  found=0
  i=${#shas[@]}
  while (( i > 0 )); do
    i=$(( i - 1 ))
    c=${shas[$i]}
    if [[ $found -eq 0 ]]; then
      if same_sha "$c" "$sha"; then
        found=1
      fi
      continue
    fi
    payload=$(gh api "repos/${repo}/commits/${c}/check-runs?check_name=Cursor%20Bugbot&per_page=100" 2>/dev/null || true)
    line=$(classify "$payload" || true)
    kind=${line%%$'\t'*}
    case $kind in
      CLEAN)
        return 0
        ;;
      NONE|SKIPPED|SKIPPED_NO_CHANGE)
        ;;
      *)
        return 1
        ;;
    esac
  done
  return 1
}

while true; do
  now=$(date +%s)
  if (( now >= deadline )); then
    emit_too_large || true
    echo "wait_bugbot: TIMEOUT last=${last_status}" >&2
    finish TIMEOUT 2
  fi
  payload=$(gh api "repos/${repo}/commits/${sha}/check-runs?check_name=Cursor%20Bugbot&per_page=100" 2>/dev/null || true)
  line=$(classify "$payload" || true)
  kind=${line%%$'\t'*}
  if [[ $line == *$'\t'* ]]; then
    detail=${line#*$'\t'}
  else
    detail=
  fi
  case $kind in
    INCOMPLETE) last_status=${detail:-pending} ;;
    WAIT) last_status=waiting ;;
    NONE) last_status=none ;;
    CLEAN|SKIPPED|SKIPPED_NO_CHANGE|FINDINGS) last_status=$kind ;;
  esac
  # The log keeps every poll. Stdout stays the one final line.
  printf '%s\t%s\t%s\n' "$(date +%s)" "${kind:-empty}" "$last_status" >> "$log"
  printf '%s\n' "$payload" >> "$log"
  case $kind in
    CLEAN|SKIPPED)
      finish "$kind" 0
      ;;
    SKIPPED_NO_CHANGE)
      if last_review_clean; then
        finish SKIPPED-CLEAN 0
      else
        finish SKIPPED 0
      fi
      ;;
    NONE|INCOMPLETE|WAIT)
      ;;
    FINDINGS)
      title=${line#*$'\t'}
      summary=${title#*$'\t'}
      title=${title%%$'\t'*}
      if [[ -n $pr ]]; then
        finish "FINDINGS title=${title} summary=${summary} comments=$(comments_for_sha)" 1
      else
        finish "FINDINGS title=${title} summary=${summary}" 1
      fi
      ;;
    *)
      # An unknown classifier line is not a result. Keep waiting.
      last_status=${kind:-unknown}
      ;;
  esac
  emit_too_large || true
  remain=$(( deadline - $(date +%s) ))
  if (( remain <= 0 )); then
    echo "wait_bugbot: TIMEOUT last=${last_status}" >&2
    finish TIMEOUT 2
  fi
  if (( remain > poll_seconds )); then
    remain=$poll_seconds
  fi
  poll_sleep "$remain"
done
