#!/usr/bin/env python3
"""Symbol index and context-pack excerpts, on a fixture and on the live tree."""
import contextlib
import os
import subprocess
import tempfile
import unittest

import index_symbols as ix

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))

FIXTURE = """\
function matchRoute(src) {
  return src.replace(/\\/skilltree\\/?.*/, "/skilltree/");
}
function outside(n) {
  var re = /}/;
  function inside() { return n; }
  return n;
}
const LIMIT = 3;
const title = "nope";
(function (root, factory) {
  const SECRET = 1;
  function listedInWrapper() { return SECRET; }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const MAX_LEN = 200;
  function escapeHtml(s) {
    return s;
  }
  const paint = (node) => {
    function nested() { return 1; }
    return node;
  };
  const one = x => x + 1;
  async function loadRow() {
    return 1;
  }
  class Box {
    open() { return 1; }
  }
  items.forEach(function (key) {
    function hidden() {}
  });
  const BASE_URL = (function () {
    function alsoHidden() {}
    return "";
  })();
  (function () {
    function nestedHidden() { return 1; }
    const NESTED_CONST = 2;
  })();
});
const ASI_LIMIT = 1
function afterAsi() { return 1; }
const ASI_ARROW = x => x + 1
function afterArrow() { return 2; }
const ASI_SUM = 1
  + 2
function afterSum() { return 3; }
const ASI_TRAIL = 1 +
  2
function afterTrail() { return 4; }
const ASI_OR = a ||
  b
function afterOr() { return 5; }
function regexIf() {
  if (ok) /}/
  return 1;
}
function regexFor() {
  for (i = 0; i < 1; i++) /}/
  return 2;
}
function regexCall() { return foo(1) / 2; }
function afterCall() { return 3; }
function propDiv() { return obj.return / 2; }
function afterProp() { return 1; }
function propCall() { return obj.catch(1) / 2; }
function afterPropCall() { return 6; }
"""


def names(symbols):
    return {(item.name, item.kind) for item in symbols}


class IndexFixtureTests(unittest.TestCase):
    def test_fixture_keeps_top_level_symbols_only(self):
        symbols = ix.index_text(FIXTURE, "fixture.js")
        got = names(symbols)
        self.assertIn(("outside", "function"), got)
        self.assertIn(("matchRoute", "function"), got)
        self.assertIn(("escapeHtml", "function"), got)
        self.assertIn(("paint", "function"), got)
        self.assertIn(("one", "function"), got)
        self.assertIn(("loadRow", "function"), got)
        self.assertIn(("listedInWrapper", "function"), got)
        self.assertIn(("Box", "class"), got)
        self.assertIn(("LIMIT", "constant"), got)
        self.assertIn(("SECRET", "constant"), got)
        self.assertIn(("MAX_LEN", "constant"), got)
        self.assertIn(("BASE_URL", "constant"), got)
        for hidden in ("inside", "nested", "hidden", "alsoHidden", "title", "open"):
            self.assertNotIn(hidden, {item.name for item in symbols})
        lines = FIXTURE.splitlines()
        outside = next(item for item in symbols if item.name == "outside")
        # The nested helper stays inside the outer function's range, but not as its own row.
        self.assertIn("function inside", "\n".join(lines[outside.start - 1:outside.end]))
        self.assertNotIn("}", lines[outside.start - 1])
        escape = next(item for item in symbols if item.name == "escapeHtml")
        self.assertEqual(lines[escape.end - 1].strip(), "}")
        self.assertIn("function escapeHtml", lines[escape.start - 1])
        for hidden in ("nestedHidden", "NESTED_CONST"):
            self.assertNotIn(hidden, {item.name for item in symbols})
        by_name = {item.name: item for item in symbols}
        self.assertIn("afterAsi", by_name)
        self.assertIn("afterArrow", by_name)
        self.assertIn("afterSum", by_name)
        self.assertIn("afterCall", by_name)
        self.assertIn("afterProp", by_name)
        self.assertIn("afterTrail", by_name)
        self.assertIn("afterOr", by_name)
        self.assertIn("afterPropCall", by_name)
        limit = by_name["ASI_LIMIT"]
        self.assertEqual(lines[limit.end - 1].strip(), "const ASI_LIMIT = 1")
        arrow = by_name["ASI_ARROW"]
        self.assertEqual(lines[arrow.end - 1].strip(), "const ASI_ARROW = x => x + 1")
        total = by_name["ASI_SUM"]
        self.assertIn("+ 2", lines[total.end - 1])
        self.assertNotIn("function afterSum", "\n".join(lines[total.start - 1:total.end]))
        trail = by_name["ASI_TRAIL"]
        self.assertEqual(lines[trail.end - 1].strip(), "2")
        self.assertNotIn("function afterTrail", "\n".join(lines[trail.start - 1:trail.end]))
        either = by_name["ASI_OR"]
        self.assertEqual(lines[either.end - 1].strip(), "b")
        self.assertNotIn("function afterOr", "\n".join(lines[either.start - 1:either.end]))
        for name in ("regexIf", "regexFor"):
            body = "\n".join(lines[by_name[name].start - 1:by_name[name].end])
            self.assertIn("return", body, name)
            self.assertNotEqual(lines[by_name[name].end - 1].strip(), "/}/")
        call = by_name["regexCall"]
        self.assertEqual(lines[call.end - 1].strip(), "function regexCall() { return foo(1) / 2; }")
        prop = by_name["propDiv"]
        self.assertEqual(lines[prop.end - 1].strip(), "function propDiv() { return obj.return / 2; }")
        called = by_name["propCall"]
        self.assertEqual(lines[called.end - 1].strip(), "function propCall() { return obj.catch(1) / 2; }")

    def test_index_is_deterministic_and_pack_prints_numbered_lines(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "fixture.js")
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(FIXTURE)
            other = os.path.join(tmp, "other.js")
            with open(other, "w", encoding="utf-8") as handle:
                handle.write("function escapeHtml(s) { return s; }\n")
            first = ix.format_index(ix.index_tree(tmp))
            second = ix.format_index(ix.index_tree(tmp))
            self.assertEqual(first, second)
            out_path = os.path.join(tmp, "index.tsv")
            code = ix.main(["--root", tmp, "--out", out_path])
            self.assertEqual(code, 0)
            with open(out_path, encoding="utf-8") as handle:
                written = handle.read()
            self.assertEqual(written, first)
            self.assertTrue(written.startswith("# file\tname\tkind\tstart\tend\n"))

            with open(os.devnull, "w", encoding="utf-8") as sink, contextlib.redirect_stdout(sink):
                code = ix.main(["--root", tmp, "--pack", "fixture.js:escapeHtml", "outside"])
            self.assertEqual(code, 0)

            pack = subprocess.run(
                ["bash", os.path.join(HERE, "context_pack.sh"), "--root", tmp, "fixture.js:outside"],
                check=False,
                text=True,
                capture_output=True,
            )
            self.assertEqual(pack.returncode, 0, pack.stderr)
            self.assertIn("function outside", pack.stdout)
            self.assertRegex(pack.stdout, r"(?m)^\d+\|function outside")
            self.assertIn("function inside", pack.stdout)

            ambiguous = subprocess.run(
                ["bash", os.path.join(HERE, "context_pack.sh"), "--root", tmp, "escapeHtml"],
                check=False,
                text=True,
                capture_output=True,
            )
            self.assertEqual(ambiguous.returncode, 2)
            self.assertEqual(ambiguous.stdout, "")
            self.assertIn("fixture.js:escapeHtml", ambiguous.stderr)
            self.assertIn("other.js:escapeHtml", ambiguous.stderr)

            with open(os.devnull, "w", encoding="utf-8") as sink, contextlib.redirect_stdout(sink):
                code = ix.main(["--root", tmp, "--pack", "--all", "escapeHtml"])
            self.assertEqual(code, 0)

            comma = subprocess.run(
                ["bash", os.path.join(HERE, "context_pack.sh"), "--root", tmp, "fixture.js:outside,escapeHtml"],
                check=False,
                text=True,
                capture_output=True,
            )
            self.assertEqual(comma.returncode, 0, comma.stderr)
            self.assertIn("function outside", comma.stdout)
            self.assertIn("function escapeHtml", comma.stdout)

            spaced = subprocess.run(
                ["bash", os.path.join(HERE, "context_pack.sh"), "--root", tmp, "fixture.js:outside", "escapeHtml"],
                check=False,
                text=True,
                capture_output=True,
            )
            self.assertEqual(spaced.returncode, 0, spaced.stderr)
            self.assertIn("## fixture.js:outside", spaced.stdout)
            self.assertIn("## fixture.js:escapeHtml", spaced.stdout)
            self.assertNotIn("## other.js:escapeHtml", spaced.stdout)

            repeated = subprocess.run(
                [
                    "bash",
                    os.path.join(HERE, "context_pack.sh"),
                    "--root",
                    tmp,
                    "fixture.js:outside",
                    "other.js:escapeHtml",
                ],
                check=False,
                text=True,
                capture_output=True,
            )
            self.assertEqual(repeated.returncode, 0, repeated.stderr)
            self.assertIn("## fixture.js:outside", repeated.stdout)
            self.assertIn("## other.js:escapeHtml", repeated.stdout)

            lookup = subprocess.run(
                [
                    "python3",
                    os.path.join(HERE, "index_symbols.py"),
                    "--root",
                    tmp,
                    "--lookup",
                    "outside",
                    "#ginkgoTree",
                    "noSuchSymbol",
                ],
                check=False,
                text=True,
                capture_output=True,
            )
            self.assertEqual(lookup.returncode, 0, lookup.stderr)
            self.assertIn("fixture.js\toutside\tfunction\t", lookup.stdout)
            self.assertIn("index_symbols: no symbol for #ginkgoTree", lookup.stderr)
            self.assertIn("index_symbols: no symbol for noSuchSymbol", lookup.stderr)
            self.assertNotIn("no symbol for outside", lookup.stderr)

    def test_css_and_empty_files_succeed_with_no_symbols(self):
        with tempfile.TemporaryDirectory() as tmp:
            js_path = os.path.join(tmp, "fixture.js")
            with open(js_path, "w", encoding="utf-8") as handle:
                handle.write(FIXTURE)
            css_path = os.path.join(tmp, "skilltree.css")
            with open(css_path, "w", encoding="utf-8") as handle:
                handle.write("#ginkgoTree { color: green; }\n")
            empty_path = os.path.join(tmp, "empty.js")
            with open(empty_path, "w", encoding="utf-8") as handle:
                handle.write("")

            lookup = subprocess.run(
                [
                    "python3",
                    os.path.join(HERE, "index_symbols.py"),
                    "--root",
                    tmp,
                    "--lookup",
                    "skilltree.css",
                    "empty.js",
                    "outside",
                ],
                check=False,
                text=True,
                capture_output=True,
            )
            self.assertEqual(lookup.returncode, 0, lookup.stderr)
            self.assertIn("## skilltree.css no indexed symbols", lookup.stdout)
            self.assertIn("## empty.js no indexed symbols", lookup.stdout)
            self.assertIn("fixture.js\toutside\tfunction\t", lookup.stdout)
            self.assertNotIn("no symbol for skilltree.css", lookup.stderr)
            self.assertNotIn("no symbol for empty.js", lookup.stderr)

            pack = subprocess.run(
                ["bash", os.path.join(HERE, "context_pack.sh"), "--root", tmp, "skilltree.css"],
                check=False,
                text=True,
                capture_output=True,
            )
            self.assertEqual(pack.returncode, 0, pack.stderr)
            self.assertIn("## skilltree.css no indexed symbols", pack.stdout)
            self.assertEqual(pack.stderr, "")

            pack_symbol = subprocess.run(
                [
                    "bash",
                    os.path.join(HERE, "context_pack.sh"),
                    "--root",
                    tmp,
                    "skilltree.css:color",
                    "fixture.js:outside",
                ],
                check=False,
                text=True,
                capture_output=True,
            )
            self.assertEqual(pack_symbol.returncode, 0, pack_symbol.stderr)
            self.assertIn("## skilltree.css no indexed symbols", pack_symbol.stdout)
            self.assertIn("function outside", pack_symbol.stdout)

            live_css = subprocess.run(
                ["bash", os.path.join(HERE, "context_pack.sh"), "skilltree.css"],
                check=False,
                cwd=REPO,
                text=True,
                capture_output=True,
            )
            self.assertEqual(live_css.returncode, 0, live_css.stderr)
            self.assertIn("skilltree.css no indexed symbols", live_css.stdout)
            self.assertNotIn("no symbol for skilltree.css", live_css.stderr)

            missing = subprocess.run(
                [
                    "bash",
                    os.path.join(HERE, "context_pack.sh"),
                    "--root",
                    tmp,
                    "missing/skilltree.css",
                ],
                check=False,
                text=True,
                capture_output=True,
            )
            self.assertNotEqual(missing.returncode, 0)
            self.assertIn("no symbol for missing/skilltree.css", missing.stderr)
            self.assertNotIn("no indexed symbols", missing.stdout)


class LiveTreeTests(unittest.TestCase):
    def test_known_symbols_and_nested_helpers_stay_out(self):
        symbols = ix.index_tree(ix.DEFAULT_JS_ROOT)
        by_file = {}
        for item in symbols:
            by_file.setdefault(item.path, set()).add(item.name)
        self.assertIn("getSupabase", by_file["public/skilltree/auth.js"])
        self.assertIn("loadManifest", by_file["public/skilltree/skilltree-data.js"])
        self.assertIn("BASE_URL", by_file["public/skilltree/skilltree.js"])
        self.assertIn("init", by_file["public/skilltree/skilltree.js"])
        self.assertIn("assignRowLayers", by_file["public/skilltree/skilltree-layout.js"])
        self.assertNotIn("layeredLayout", by_file["public/skilltree/skilltree-layout.js"])
        self.assertIn("renderQuiz", by_file["public/skilltree/skilltree-quiz.js"])
        self.assertIn("startTour", by_file["public/skilltree/skilltree-tour.js"])
        self.assertIn("escapeHtml", by_file["public/skilltree/explainer-md.js"])
        self.assertIn("simulate", by_file["public/skilltree/simcore.js"])
        self.assertIn("numOr", by_file["public/skilltree/simcore.js"])
        self.assertNotIn("counts", by_file["public/skilltree/simcore.js"])
        self.assertNotIn("finished", by_file["public/skilltree/simcore.js"])
        self.assertIn("requiredLength", by_file["public/skilltree/ginkgo-render-layout.js"])
        self.assertIn("layout", by_file["public/skilltree/ginkgo-render-layout.js"])
        self.assertIn("draw", by_file["public/skilltree/ginkgo-render.js"])
        self.assertIn("hitAt", by_file["public/skilltree/ginkgo-live-input.js"])
        self.assertIn("frameScope", by_file["public/skilltree/ginkgo-live-camera.js"])
        self.assertIn("start", by_file["public/skilltree/ginkgo-live.js"])
        self.assertIn("decorativePlan", by_file["public/skilltree/ginkgo-render-decor.js"])
        self.assertIn("ensurePanBitmap", by_file["public/skilltree/ginkgo-render-snap.js"])
        self.assertIn("leafSymbols", by_file["public/skilltree/ginkgo-render-draw.js"])
        self.assertIn("layoutBadges", by_file["public/skilltree/ginkgo-render-labels.js"])
        self.assertTrue(by_file["public/skilltree/ginkgo-scale.js"])
        skilltree = [item for item in symbols if item.path.endswith("/skilltree.js")]
        self.assertGreaterEqual(len(skilltree), 2)
        self.assertLess(len(skilltree), 3000)
        split = [
            item for item in symbols
            if item.path.endswith("/skilltree.js") or "/skilltree-" in item.path
        ]
        self.assertGreater(len(split), 50)
        supabase = next(item for item in symbols if item.path.endswith("/auth.js") and item.name == "getSupabase")
        disk = ix.disk_path(ix.DEFAULT_JS_ROOT, supabase.path)
        with open(disk, encoding="utf-8") as handle:
            lines = handle.read().splitlines()
        self.assertIn("function getSupabase", lines[supabase.start - 1])
        self.assertEqual(lines[supabase.end - 1].strip(), "}")

        pack = subprocess.run(
            ["bash", os.path.join(HERE, "context_pack.sh"), "auth.js:getSupabase"],
            check=False,
            cwd=REPO,
            text=True,
            capture_output=True,
        )
        self.assertEqual(pack.returncode, 0, pack.stderr)
        self.assertIn("function getSupabase", pack.stdout)
        self.assertIn(f"{supabase.start}|", pack.stdout)

        ginkgo = subprocess.run(
            [
                "bash",
                os.path.join(HERE, "context_pack.sh"),
                "public/skilltree/ginkgo-live-input.js:hitAt",
                "public/skilltree/ginkgo-live-camera.js:frameScope",
                "fitSearchTarget",
            ],
            check=False,
            cwd=REPO,
            text=True,
            capture_output=True,
        )
        self.assertEqual(ginkgo.returncode, 0, ginkgo.stderr)
        self.assertIn("function hitAt", ginkgo.stdout)
        self.assertIn("function frameScope", ginkgo.stdout)
        self.assertIn("function fitSearchTarget", ginkgo.stdout)

        lookup = subprocess.run(
            [
                "python3",
                os.path.join(HERE, "index_symbols.py"),
                "--lookup",
                "hitAt",
                "#ginkgoTree",
                "decorativePlan",
            ],
            check=False,
            cwd=REPO,
            text=True,
            capture_output=True,
        )
        self.assertEqual(lookup.returncode, 0, lookup.stderr)
        self.assertIn("public/skilltree/ginkgo-live-input.js\thitAt\t", lookup.stdout)
        self.assertIn("public/skilltree/ginkgo-render-decor.js\tdecorativePlan\t", lookup.stdout)
        self.assertRegex(lookup.stdout, r"ginkgo-live-input\.js\thitAt\tfunction\t\d+\t\d+\t.+")
        self.assertIn("index_symbols: no symbol for #ginkgoTree", lookup.stderr)


if __name__ == "__main__":
    unittest.main()
