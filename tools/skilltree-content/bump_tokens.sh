#!/usr/bin/env bash
# Rewrite ?v= tokens to the first 8 hex characters of each file's sha256.
# Every token is compared with the current file contents, including assets
# whose token was already changed earlier on the same branch. A re-run is a
# clean no-op when every hash already matches. Tokens in <script>/<link>
# tags and in #ginkgoAssets / #lazyAssets are all rewritten. A scratch
# index.html path (optional argument) uses the same hash rule. Prints each
# asset as bumped or unchanged. Quoted `file?v=` tokens are rewritten too,
# including the boot `fetchJson('tree-shape.json?v=...')` call.
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
html=${1:-$root/public/skilltree/index.html}

python3 - "$html" <<'PY'
import hashlib
import os
import re
import sys

html_path = sys.argv[1]
if not os.path.isfile(html_path):
    sys.stderr.write(f"bump_tokens: missing {html_path}\n")
    raise SystemExit(1)

directory = os.path.dirname(os.path.abspath(html_path))
with open(html_path, encoding="utf-8") as handle:
    text = handle.read()

# Quoted file?v=token covers href/src attributes and boot fetches such as
# fetchJson('tree-shape.json?v=...'). A comment that mentions ?v= with no
# filename is left alone.
pattern = re.compile(
    r'(?P<quote>["\'])(?P<file>[^"\'?\s]+)\?v=(?P<token>[^"\'&\s]+)(?P=quote)'
)

order = []
tokens_by_file = {}
for match in pattern.finditer(text):
    rel = match.group("file")
    tokens_by_file.setdefault(rel, []).append(match.group("token"))
    if rel not in order:
        order.append(rel)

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
    digest = token_for(rel)
    quote = match.group("quote")
    return f"{quote}{rel}?v={digest}{quote}"


new = pattern.sub(repl, text)
if new != text:
    with open(html_path, "w", encoding="utf-8") as handle:
        handle.write(new)

bumped = unchanged = 0
for rel in order:
    digest = token_for(rel)
    olds = tokens_by_file[rel]
    if all(token == digest for token in olds):
        unchanged += 1
        print(f"unchanged {rel}")
    else:
        bumped += 1
        print(f"bumped {rel} {olds[0]} -> {digest}")

print(f"bump_tokens: bumped={bumped} skipped=0 unchanged={unchanged}")
PY
