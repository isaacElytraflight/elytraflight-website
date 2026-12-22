#!/usr/bin/env bash
# Print exact source excerpts for file:symbol names, or bare symbols resolved
# through the symbol index. One call replaces a lookup plus a read per symbol.
# Ginkgo modules (ginkgo-live.js, ginkgo-live-*.js, ginkgo-render.js, ginkgo-render-*.js, ginkgo-scale.js) are indexed
# with the rest of public/skilltree/*.js.
#
#   bash tools/skilltree-content/context_pack.sh auth.js:getSupabase loadManifest
#   bash tools/skilltree-content/context_pack.sh ginkgo-live-input.js:hitAt frameScope
#   bash tools/skilltree-content/context_pack.sh ginkgo-live-input.js:hitAt,frameScope
#   bash tools/skilltree-content/context_pack.sh --root DIR fixture.js:escapeHtml
#   bash tools/skilltree-content/context_pack.sh --all init
#
# After a file:symbol, later bare names are symbols in that same file.
# Comma-separated names on one file: token and repeated file:sym forms still work.
# A bare name with no file context that matches more than one file exits 2 and
# lists the matches instead of printing every body. Pass file:symbol, or --all.
# A CSS file, or any file with no indexed symbols, prints a short note and
# exits 0.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
exec python3 "$here/index_symbols.py" --pack "$@"
