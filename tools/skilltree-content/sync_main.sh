#!/usr/bin/env bash
# Fetch origin and merge origin/main (never rebase).
# Conflicts limited to derived docs take main's copy (--theirs on this merge),
# then regenerate. A failed regeneration aborts the merge.
# Any other conflict aborts the merge.
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"

batch=""
snapshotted=0
before_untracked=$(mktemp)
after_untracked=$(mktemp)
trap 'rm -f "$before_untracked" "$after_untracked"' EXIT

abort_regen() {
  local status=$1 path
  echo "sync_main: regeneration failed (exit $status); aborting merge" >&2
  if [[ $snapshotted -eq 1 ]]; then
    git ls-files --others --exclude-standard | sort >"$after_untracked" || true
    while IFS= read -r path; do
      [[ -n $path ]] || continue
      rm -f -- "$path"
    done < <(comm -13 "$before_untracked" "$after_untracked")
  fi
  # merge --abort refuses once regeneration has edited a resolved file.
  git reset --hard HEAD || true
  merge_head=$(git rev-parse --git-path MERGE_HEAD || true)
  if [[ -n $merge_head && -f $merge_head ]]; then
    git merge --abort || true
  fi
  echo "sync_main: merge aborted" >&2
  exit "$status"
}

usage() {
  cat <<'EOF'
Usage: sync_main.sh [--batch <id>]

  git fetch origin && git merge origin/main

  Derived files (conflict resolution takes origin/main, then regenerates):
    docs/content-versions.json
    docs/catalog-snapshot.json
    docs/CHANGELOG.md
    docs/cs189-content-batches.md

  Regeneration (only when one of those files conflicts) runs:
    python3 tools/skilltree-content/build.py
    node public/skilltree/tests/write-catalog-snapshot.js
    python3 tools/skilltree-content/write_batch_docs.py --batch <id>
  --batch is required in that case.
  docs/cs189-content-batches.md has no generator: the merge keeps origin/main
  and prints a path to this branch's copy. A failed regeneration aborts.

  A conflict in any other file aborts the merge, lists the files, and exits
  non-zero.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help)
      usage
      exit 0
      ;;
    --batch)
      if [[ $# -lt 2 || -z ${2:-} ]]; then
        echo "sync_main: --batch requires an id" >&2
        exit 1
      fi
      batch=$2
      shift 2
      ;;
    *)
      echo "sync_main: unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ -n $batch && ! $batch =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "sync_main: invalid batch id: $batch" >&2
  exit 1
fi

merge_head=$(git rev-parse --git-path MERGE_HEAD)
if [[ -f $merge_head ]]; then
  echo "sync_main: a merge is already in progress; finish it or run git merge --abort" >&2
  exit 1
fi

if [[ -n $(git status --porcelain --untracked-files=no) ]]; then
  echo "sync_main: commit or stash tracked changes first" >&2
  git status --porcelain --untracked-files=no >&2
  exit 1
fi

derived=(
  docs/content-versions.json
  docs/catalog-snapshot.json
  docs/CHANGELOG.md
  docs/cs189-content-batches.md
)

is_derived() {
  local f=$1 d
  for d in "${derived[@]}"; do
    if [[ $f == "$d" ]]; then
      return 0
    fi
  done
  return 1
}

echo "sync_main: fetching origin"
git fetch origin

echo "sync_main: merging origin/main"
set +e
GIT_MERGE_AUTOEDIT=no git merge origin/main
merge_status=$?
set -e

if [[ $merge_status -eq 0 ]]; then
  echo "sync_main: merged origin/main with no conflicts"
  exit 0
fi

if [[ ! -f $merge_head ]]; then
  echo "sync_main: merge failed (exit $merge_status)" >&2
  exit "$merge_status"
fi

mapfile -t conflicts < <(git diff --name-only --diff-filter=U)
if [[ ${#conflicts[@]} -eq 0 ]]; then
  echo "sync_main: merge failed without a conflict list (exit $merge_status); aborting" >&2
  git merge --abort
  exit 1
fi

other=()
for f in "${conflicts[@]}"; do
  if ! is_derived "$f"; then
    other+=("$f")
  fi
done

if [[ ${#other[@]} -gt 0 ]]; then
  echo "sync_main: aborting merge; a conflict is outside the derived files:"
  printf '  %s\n' "${conflicts[@]}"
  git merge --abort
  echo "sync_main: merge aborted"
  exit 1
fi

if [[ -z $batch ]]; then
  echo "sync_main: --batch <id> is required to regenerate derived files:"
  printf '  %s\n' "${conflicts[@]}"
  git merge --abort
  echo "sync_main: merge aborted"
  exit 1
fi

echo "sync_main: taking origin/main for derived conflicts"
for f in "${conflicts[@]}"; do
  if [[ $f == docs/cs189-content-batches.md ]]; then
    ours_plan=$(mktemp)
    if git show ":2:$f" >"$ours_plan"; then
      echo "sync_main: $f is hand-written; kept origin/main. This branch's copy: $ours_plan"
    else
      rm -f "$ours_plan"
      echo "sync_main: $f is hand-written; kept origin/main (no branch copy to save)"
    fi
  fi
  git checkout --theirs -- "$f" || abort_regen $?
  git add -- "$f" || abort_regen $?
  echo "  theirs: $f"
done

git ls-files --others --exclude-standard | sort >"$before_untracked"
snapshotted=1

echo "sync_main: regenerating (build.py, write-catalog-snapshot.js, write_batch_docs.py --batch $batch)"
python3 tools/skilltree-content/build.py || abort_regen $?
node public/skilltree/tests/write-catalog-snapshot.js || abort_regen $?
python3 tools/skilltree-content/write_batch_docs.py --batch "$batch" || abort_regen $?

git add -u -- \
  docs/content-versions.json \
  docs/catalog-snapshot.json \
  docs/CHANGELOG.md \
  docs/cs189-content-batches.md \
  docs/briefs \
  docs/reports \
  public/skilltree/manifest.json \
  public/skilltree/index.html \
  public/skilltree/banks \
  public/skilltree/explainers \
  public/skilltree
git ls-files --others --exclude-standard | sort >"$after_untracked"
while IFS= read -r path; do
  [[ -n $path ]] || continue
  if [[ $path == "docs/briefs/${batch}.md" || $path == "docs/reports/${batch}.md" \
    || $path == public/skilltree/skills.*.json \
    || $path == public/skilltree/collections.*.json \
    || $path == public/skilltree/banks/*.json \
    || $path == public/skilltree/explainers/*.json \
    || $path == public/skilltree/manifest.json \
    || $path == public/skilltree/index.html ]]; then
    git add -- "$path"
    echo "  added $path"
  fi
done < <(comm -13 "$before_untracked" "$after_untracked")

mapfile -t still < <(git diff --name-only --diff-filter=U)
if [[ ${#still[@]} -gt 0 ]]; then
  echo "sync_main: still unmerged after regeneration:" >&2
  printf '  %s\n' "${still[@]}" >&2
  abort_regen 1
fi

echo "sync_main: completing merge commit"
git commit --no-edit || abort_regen $?
echo "sync_main: merge committed $(git rev-parse --short HEAD)"
