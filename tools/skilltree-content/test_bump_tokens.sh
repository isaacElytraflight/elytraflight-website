#!/usr/bin/env bash
# Idempotent ?v= rewrite on a scratch copy of index.html. Does not edit the served page.
set -eu

root=$(cd "$(dirname "$0")/../.." && pwd)
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
cp "$root/public/skilltree/index.html" "$scratch/index.html"

python3 - "$root" "$scratch" <<'PY'
import os
import re
import shutil
import sys

root, scratch = sys.argv[1], sys.argv[2]
html = os.path.join(scratch, "index.html")
text = open(html, encoding="utf-8").read()
files = re.findall(r'(?:href|src)="([^"?]+)\?v=', text)
if not files:
    raise SystemExit("no ?v= tokens in the scratch copy")
src_dir = os.path.join(root, "public", "skilltree")
for rel in files:
    src = os.path.join(src_dir, rel)
    if not os.path.isfile(src):
        raise SystemExit(f"missing source {rel}")
    dest = os.path.join(scratch, rel)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.copyfile(src, dest)
corrupted = re.sub(r'(\?v=)[^"&\s]+', r'\g<1>00000000', text)
if corrupted == text:
    raise SystemExit("failed to corrupt tokens")
open(html, "w", encoding="utf-8").write(corrupted)
PY

bash "$root/tools/skilltree-content/bump_tokens.sh" "$scratch/index.html"

python3 - "$scratch" <<'PY'
import hashlib
import os
import re
import sys

scratch = sys.argv[1]
html = os.path.join(scratch, "index.html")
text = open(html, encoding="utf-8").read()
pairs = re.findall(r'(?:href|src)="([^"?]+)\?v=([^"&\s]+)', text)
if not pairs:
    raise SystemExit("no tokens after bump")
for rel, token in pairs:
    data = open(os.path.join(scratch, rel), "rb").read()
    expect = hashlib.sha256(data).hexdigest()[:8]
    if token != expect:
        raise SystemExit(f"{rel}: {token} != {expect}")
print(f"checked {len(pairs)} tokens")
PY

cp "$scratch/index.html" "$scratch/first.html"
bash "$root/tools/skilltree-content/bump_tokens.sh" "$scratch/index.html"
cmp "$scratch/first.html" "$scratch/index.html"
git -C "$root" diff --exit-code -- public/skilltree/index.html
echo ok
