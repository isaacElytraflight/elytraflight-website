#!/usr/bin/env bash
# Fetch origin and merge origin/main (never rebase).
# Conflicts limited to derived docs take main's copy (--theirs on this merge),
# then regenerate with build.py and write_batch_docs.py --batch <id>.
# Any other conflict aborts the merge.
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"

batch=""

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
    python3 tools/skilltree-content/write_batch_docs.py --batch <id>
  --batch is required in that case.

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
  git checkout --theirs -- "$f"
  git add -- "$f"
  echo "  theirs: $f"
done

echo "sync_main: regenerating (build.py, write_batch_docs.py --batch $batch)"
python3 tools/skilltree-content/build.py
python3 tools/skilltree-content/write_batch_docs.py --batch "$batch"

git add -u -- \
  docs/content-versions.json \
  docs/catalog-snapshot.json \
  docs/CHANGELOG.md \
  docs/cs189-content-batches.md \
  docs/briefs \
  docs/reports \
  public/skilltree
git add -- \
  docs/briefs \
  docs/reports \
  public/skilltree/manifest.json \
  public/skilltree/index.html \
  public/skilltree/banks \
  public/skilltree/explainers
shopt -s nullglob
hashed=(public/skilltree/skills.*.json public/skilltree/collections.*.json)
if [[ ${#hashed[@]} -gt 0 ]]; then
  git add -- "${hashed[@]}"
fi

mapfile -t still < <(git diff --name-only --diff-filter=U)
if [[ ${#still[@]} -gt 0 ]]; then
  echo "sync_main: still unmerged after regeneration:" >&2
  printf '  %s\n' "${still[@]}" >&2
  exit 1
fi

echo "sync_main: completing merge commit"
git commit --no-edit
echo "sync_main: merge committed $(git rev-parse --short HEAD)"
