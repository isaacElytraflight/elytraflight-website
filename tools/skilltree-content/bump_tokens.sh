#!/usr/bin/env bash
# Rewrite ?v= tokens to the first 8 hex characters of each file's sha256.
# On the repo's public/skilltree/index.html, skip an asset whose token
# already differs from origin/main, so a second run on that branch is a
# no-op. A scratch index.html (optional path argument) still rewrites every
# token. Prints each asset as bumped, skipped, or unchanged.
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
html=${1:-$root/public/skilltree/index.html}
repo_html=$root/public/skilltree/index.html
main_html=$(mktemp)
trap 'rm -f "$main_html"' EXIT

html_real=$(python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$html")
repo_real=$(python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$repo_html")
if [[ $html_real == "$repo_real" ]]; then
  echo "bump_tokens: fetching origin"
  git -C "$root" fetch origin
  git -C "$root" show origin/main:public/skilltree/index.html >"$main_html"
else
  : >"$main_html"
fi

python3 - "$html" "$main_html" <<'PY'
import hashlib
import os
import re
import sys

html_path = sys.argv[1]
main_path = sys.argv[2]
if not os.path.isfile(html_path):
    sys.stderr.write(f"bump_tokens: missing {html_path}\n")
    raise SystemExit(1)

directory = os.path.dirname(os.path.abspath(html_path))
with open(html_path, encoding="utf-8") as handle:
    text = handle.read()
main_text = ""
if os.path.isfile(main_path) and os.path.getsize(main_path) > 0:
    with open(main_path, encoding="utf-8") as handle:
        main_text = handle.read()

pattern = re.compile(
    r'(?P<prefix>(?:href|src)=["\'])(?P<file>[^"\'?\s]+)\?v=(?P<token>[^"\'&\s]+)'
)

main_tokens = {}
for match in pattern.finditer(main_text):
    main_tokens.setdefault(match.group("file"), match.group("token"))

order = []
tokens_by_file = {}
for match in pattern.finditer(text):
    rel = match.group("file")
    tokens_by_file.setdefault(rel, []).append(match.group("token"))
    if rel not in order:
        order.append(rel)

skip = set()
for rel, tokens in tokens_by_file.items():
    main_token = main_tokens.get(rel)
    if main_token is not None and any(token != main_token for token in tokens):
        skip.add(rel)

cache = {}


def token_for(rel):
    if rel in cache:
        return cache[rel]
    target = os.path.normpath(os.path.join(directory, rel))
    if not os.path.isfile(target):
        sys.stderr.write(f"bump_tokens: missing {rel}\n")
        raise SystemExit(1)
    with open(target, "rb") as handle:
        digest = hashlib.sha256(handle.read()).hexdigest()[:8]
    cache[rel] = digest
    return digest


def repl(match):
    rel = match.group("file")
    if rel in skip:
        return match.group(0)
    digest = token_for(rel)
    return f"{match.group('prefix')}{rel}?v={digest}"


new = pattern.sub(repl, text)
if new != text:
    with open(html_path, "w", encoding="utf-8") as handle:
        handle.write(new)

bumped = skipped = unchanged = 0
for rel in order:
    if rel in skip:
        skipped += 1
        print(f"skipped {rel}")
        continue
    digest = token_for(rel)
    olds = tokens_by_file[rel]
    if all(token == digest for token in olds):
        unchanged += 1
        print(f"unchanged {rel}")
    else:
        bumped += 1
        print(f"bumped {rel} {olds[0]} -> {digest}")

print(f"bump_tokens: bumped={bumped} skipped={skipped} unchanged={unchanged}")
PY
