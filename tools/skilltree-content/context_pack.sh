#!/usr/bin/env bash
# Print exact source excerpts for file:symbol names, or bare symbols resolved
# through the symbol index. One call replaces a lookup plus a read per symbol.
#
#   bash tools/skilltree-content/context_pack.sh auth.js:getSupabase loadManifest
#   bash tools/skilltree-content/context_pack.sh --root DIR fixture.js:escapeHtml
#   bash tools/skilltree-content/context_pack.sh --all init
#
# A bare name that matches more than one file exits 2 and lists the matches
# instead of printing every body. Pass file:symbol, or --all to print them.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
exec python3 "$here/index_symbols.py" --pack "$@"
