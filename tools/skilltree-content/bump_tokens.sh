#!/usr/bin/env bash
# Rewrite every ?v= token in public/skilltree/index.html to the first 8 hex
# characters of the referenced file's sha256. A second run changes nothing.
# Optional argument: path to an index.html, for a scratch copy.
set -eu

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

pattern = re.compile(
    r'(?P<prefix>(?:href|src)=["\'])(?P<file>[^"\'?\s]+)\?v=(?P<token>[^"\'&\s]+)'
)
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
    digest = token_for(match.group("file"))
    return f"{match.group('prefix')}{match.group('file')}?v={digest}"


new = pattern.sub(repl, text)
if new != text:
    with open(html_path, "w", encoding="utf-8") as handle:
        handle.write(new)
PY
