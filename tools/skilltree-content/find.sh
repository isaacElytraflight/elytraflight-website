#!/usr/bin/env bash
# Capped search. A path is required so a bare pattern cannot scan the repo.
#   bash tools/skilltree-content/find.sh <pattern> <path> [path...]
#   bash tools/skilltree-content/find.sh --allow-wide <pattern> <path>
# Scoped paths: public/skilltree, tools, docs, skilltree, scripts, src.
# public/skilltree/banks and public/skilltree/explainers are generated trees.
# They are refused unless --allow-wide is set (that flag also passes --no-ignore,
# because .rgignore hides them). node_modules and .git stay excluded either way.
# At most 40 match lines. A longer hit list prints the total and a truncation note.
set -eu

root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"

if ! command -v rg >/dev/null 2>&1; then
  echo "find.sh: rg is not installed" >&2
  exit 2
fi

allow=0
raw=()
for arg in "$@"; do
  if [[ $arg == --allow-wide ]]; then
    allow=1
  else
    raw+=("$arg")
  fi
done
if [[ ${#raw[@]} -lt 1 || -z ${raw[0]} ]]; then
  echo "usage: find.sh [--allow-wide] <pattern> <path> [path...]" >&2
  exit 2
fi

pattern=${raw[0]}
paths=()
if [[ ${#raw[@]} -gt 1 ]]; then
  paths=("${raw[@]:1}")
fi

normalize_path() {
  local p=$1
  if [[ $p == /* ]]; then
    case $p in
      "$root"/*) p=${p#"$root"/} ;;
      "$root") p=. ;;
      *)
        echo "find.sh: path is outside the repo: $1" >&2
        exit 2
        ;;
    esac
  fi
  p=${p#./}
  if [[ $p == *..* ]]; then
    echo "find.sh: refusing a path that contains .. ($1)" >&2
    exit 2
  fi
  printf '%s' "$p"
}

is_generated() {
  case $1 in
    public/skilltree/banks|public/skilltree/banks/*) return 0 ;;
    public/skilltree/explainers|public/skilltree/explainers/*) return 0 ;;
  esac
  return 1
}

is_scoped() {
  case $1 in
    public/skilltree|public/skilltree/*) return 0 ;;
    tools|tools/*) return 0 ;;
    docs|docs/*) return 0 ;;
    skilltree|skilltree/*) return 0 ;;
    scripts|scripts/*) return 0 ;;
    src|src/*) return 0 ;;
  esac
  return 1
}

if [[ ${#paths[@]} -eq 0 ]]; then
  echo "find.sh: refusing a whole-repo search. Pass a scoped path under public/skilltree, tools, docs, skilltree, scripts, or src." >&2
  echo "usage: find.sh [--allow-wide] <pattern> <path> [path...]" >&2
  echo "Generated public/skilltree/banks and public/skilltree/explainers need --allow-wide." >&2
  exit 2
fi

checked=()
for path in "${paths[@]}"; do
  rel=$(normalize_path "$path")
  if [[ -z $rel || $rel == . ]]; then
    if [[ $allow -eq 0 ]]; then
      echo "find.sh: refusing a whole-repo search of '$path'. Pass a scoped path, or --allow-wide." >&2
      exit 2
    fi
    checked+=(".")
    continue
  fi
  if is_generated "$rel" && [[ $allow -eq 0 ]]; then
    echo "find.sh: refusing $rel (generated). Pass --allow-wide to search it." >&2
    exit 2
  fi
  if ! is_scoped "$rel" && [[ $allow -eq 0 ]]; then
    echo "find.sh: refusing unscoped path '$rel'. Use public/skilltree, tools, docs, skilltree, scripts, or src, or pass --allow-wide." >&2
    exit 2
  fi
  checked+=("$rel")
done

globs=(
  --glob '!**/.git/**'
  --glob '!**/node_modules/**'
)
if [[ $allow -eq 0 ]]; then
  globs+=(--glob '!**/public/skilltree/banks/**' --glob '!**/public/skilltree/explainers/**')
fi
ignore=()
if [[ $allow -eq 1 ]]; then
  # .rgignore hides the generated trees. The override has to see them.
  ignore=(--no-ignore)
fi

out=$(mktemp)
err=$(mktemp)
trap 'rm -f "$out" "$err"' EXIT
set +e
rg --color never --max-columns 200 --max-columns-preview --no-heading -n \
  "${ignore[@]}" "${globs[@]}" -- "$pattern" "${checked[@]}" >"$out" 2>"$err"
status=$?
set -e
if [[ $status -eq 2 ]]; then
  cat "$err" >&2
  exit 2
fi
total=$(wc -l < "$out" | tr -d ' ')
if [[ $total -eq 0 ]]; then
  exit 0
fi
head -n 40 "$out"
if [[ $total -gt 40 ]]; then
  echo "[find.sh: showing 40 of ${total} matches; narrow the pattern or the path]"
fi
