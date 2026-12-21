#!/usr/bin/env bash
# Idempotent ?v= rewrite on a scratch copy of index.html. Does not edit the served page.
# Also covers a second edit on the same branch, including #ginkgoAssets and #lazyAssets.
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
files = re.findall(r'["\']([^"\'?\s]+)\?v=', text)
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
corrupted = re.sub(r'(\?v=)[^"\'&\s]+', r'\g<1>00000000', text)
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
pairs = re.findall(r'["\']([^"\'?\s]+)\?v=([^"\'&\s]+)["\']', text)
if not pairs:
    raise SystemExit("no tokens after bump")
if "fetchJson('tree-shape.json?v=" not in text and 'fetchJson("tree-shape.json?v=' not in text:
    raise SystemExit("boot fetchJson token missing")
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

# Second edit on the same branch: tokens already differ from the first bump,
# and a later content change must still rewrite every matching ?v= hash.
python3 - "$scratch" <<'PY'
import hashlib
import os
import re
import sys

scratch = sys.argv[1]
html = os.path.join(scratch, "index.html")
text = open(html, encoding="utf-8").read()

def template_files(template_id):
    match = re.search(
        r'<template id="%s">(.*?)</template>' % re.escape(template_id),
        text,
        re.S,
    )
    if not match:
        raise SystemExit(f"missing #{template_id}")
    found = re.findall(r'(?:href|src)="([^"?]+)\?v=', match.group(1))
    if not found:
        raise SystemExit(f"#{template_id} has no ?v= tokens")
    return found

ginkgo = template_files("ginkgoAssets")
lazy = template_files("lazyAssets")
script_or_link = re.findall(
    r'<(?:script|link)\b[^>]*(?:href|src)="([^"?]+)\?v=',
    text,
)
if not script_or_link:
    raise SystemExit("no <script>/<link> ?v= tokens")

# One file from each surface named in the regression, plus the boot fetch.
edits = [ginkgo[0], lazy[0], script_or_link[0], "tree-shape.json"]
for rel in edits:
    path = os.path.join(scratch, rel)
    with open(path, "ab") as handle:
        handle.write(b"\n/* second-edit */\n")

open(os.path.join(scratch, "second-edit-files.txt"), "w", encoding="utf-8").write(
    "\n".join(edits) + "\n"
)
print("second-edit files: " + ", ".join(edits))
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
pairs = re.findall(r'["\']([^"\'?\s]+)\?v=([^"\'&\s]+)["\']', text)
edited = set(open(os.path.join(scratch, "second-edit-files.txt"), encoding="utf-8").read().split())
seen_edited = set()
for rel, token in pairs:
    data = open(os.path.join(scratch, rel), "rb").read()
    expect = hashlib.sha256(data).hexdigest()[:8]
    if token != expect:
        raise SystemExit(f"after second edit {rel}: {token} != {expect}")
    if rel in edited:
        seen_edited.add(rel)
        if token == "00000000":
            raise SystemExit(f"{rel} kept a stale token")
if seen_edited != edited:
    raise SystemExit(f"second-edit tokens missing: {sorted(edited - seen_edited)}")

def tokens_in(template_id):
    match = re.search(
        r'<template id="%s">(.*?)</template>' % re.escape(template_id),
        text,
        re.S,
    )
    return re.findall(r'(?:href|src)="([^"?]+)\?v=([^"&\s]+)', match.group(1))

for template_id in ("ginkgoAssets", "lazyAssets"):
    for rel, token in tokens_in(template_id):
        data = open(os.path.join(scratch, rel), "rb").read()
        expect = hashlib.sha256(data).hexdigest()[:8]
        if token != expect:
            raise SystemExit(f"#{template_id} {rel}: {token} != {expect}")
fetch = re.search(r"fetchJson\('tree-shape\.json\?v=([^']+)'\)", text)
if not fetch:
    raise SystemExit("boot fetchJson token missing after second edit")
shape = open(os.path.join(scratch, "tree-shape.json"), "rb").read()
expect = hashlib.sha256(shape).hexdigest()[:8]
if fetch.group(1) != expect:
    raise SystemExit(f"fetchJson tree-shape.json: {fetch.group(1)} != {expect}")
print("second edit updated every token")
PY

cp "$scratch/index.html" "$scratch/second.html"
bash "$root/tools/skilltree-content/bump_tokens.sh" "$scratch/index.html"
cmp "$scratch/second.html" "$scratch/index.html"

# Served-page path: copy the script into a fake repo so the default html path
# is treated as public/skilltree/index.html. A second edit must still bump.
fake=$(mktemp -d)
trap 'rm -rf "$scratch" "$fake"' EXIT
mkdir -p "$fake/tools/skilltree-content" "$fake/public/skilltree"
cp "$root/tools/skilltree-content/bump_tokens.sh" "$fake/tools/skilltree-content/"
python3 - "$scratch" "$fake" <<'PY'
import os
import re
import shutil
import sys

scratch, fake = sys.argv[1], sys.argv[2]
src_html = os.path.join(scratch, "index.html")
dest_dir = os.path.join(fake, "public", "skilltree")
shutil.copyfile(src_html, os.path.join(dest_dir, "index.html"))
text = open(src_html, encoding="utf-8").read()
for rel in re.findall(r'["\']([^"\'?\s]+)\?v=', text):
    src = os.path.join(scratch, rel)
    dest = os.path.join(dest_dir, rel)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.copyfile(src, dest)
# Make one already-bumped token stale relative to a further edit.
target = re.search(r'<template id="ginkgoAssets">.*?src="([^"?]+)\?v=', text, re.S).group(1)
with open(os.path.join(dest_dir, target), "ab") as handle:
    handle.write(b"\n/* served-page second edit */\n")
open(os.path.join(fake, "edited.txt"), "w", encoding="utf-8").write(target)
PY
bash "$fake/tools/skilltree-content/bump_tokens.sh"
python3 - "$fake" <<'PY'
import hashlib
import os
import re
import sys

fake = sys.argv[1]
html = os.path.join(fake, "public", "skilltree", "index.html")
text = open(html, encoding="utf-8").read()
rel = open(os.path.join(fake, "edited.txt"), encoding="utf-8").read().strip()
token = re.search(r'src="%s\?v=([^"]+)"' % re.escape(rel), text).group(1)
data = open(os.path.join(fake, "public", "skilltree", rel), "rb").read()
expect = hashlib.sha256(data).hexdigest()[:8]
if token != expect:
    raise SystemExit(f"served-page second edit {rel}: {token} != {expect}")
print("served-page second edit updated " + rel)
PY

# Missing asset fails closed and does not rewrite the html.
missing=$(mktemp -d)
trap 'rm -rf "$scratch" "$fake" "$missing"' EXIT
printf '%s\n' '<script src="gone.js?v=aaaaaaaa"></script>' >"$missing/index.html"
set +e
bash "$root/tools/skilltree-content/bump_tokens.sh" "$missing/index.html" >"$missing/out" 2>"$missing/err"
code=$?
set -e
if [[ $code -eq 0 ]]; then
  echo "missing asset was accepted" >&2
  exit 1
fi
if ! grep -q 'missing gone.js' "$missing/err"; then
  echo "missing asset error was unclear" >&2
  cat "$missing/err" >&2
  exit 1
fi
grep -q 'gone.js?v=aaaaaaaa' "$missing/index.html"

git -C "$root" diff --exit-code -- public/skilltree/index.html
echo ok
