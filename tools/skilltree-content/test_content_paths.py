#!/usr/bin/env python3
"""Path classifier for the browser-suite decision in run_gates.py."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import reference_gate  # noqa: E402
import run_gates  # noqa: E402


CONTENT = [
    "skilltree/bank/bode.json",
    "./skilltree/explainers/bode.json",
    "skilltree/bank_retired/v3_archive.json",
    "skilltree/skills.json",
    "skilltree/collections.json",
    "skilltree/deep_quota_grandfather.json",
    "skilltree/gen/s_bode.py",
    "skilltree/verify_me132_b1.py",
    "skilltree/verify_sg057_g1.py",
    "public/skilltree/banks/bode.1237d4f0.json",
    "public/skilltree/explainers/bode.1cfc30db.json",
    "public/skilltree/manifest.json",
    "public/skilltree/skills.f25abd9f.json",
    "public/skilltree/collections.6c18ba13.json",
    "tools/skilltree-content/reference_allowlist.txt",
    "tools/skilltree-content/me132_b1_gen.py",
    "tools/skilltree-content/sg057_g1_gen.py",
    "tools/skilltree-content/banklib.py",
    "tools/skilltree-content/s_bode.py",
    "docs/briefs/me132-b1.md",
    "docs/reports/me132-b1.md",
    "docs/gates/me132-b1.json",
    "docs/batches/me132-b1.json",
    "docs/CHANGELOG.md",
    "docs/content-versions.json",
    "docs/notation.md",
    "docs/sources.md",
    "docs/dedupe-decisions.json",
    "docs/skill-tree-content-SOP.md",
    "docs/batch-starter.md",
    "docs/math51-content-batches.md",
]

NOT_CONTENT = [
    "public/skilltree/skilltree.js",
    "public/skilltree/skilltree.css",
    "public/skilltree/index.html",
    "public/skilltree/admin.js",
    "public/skilltree/tests/test.js",
    "public/skilltree/tests/test-content.js",
    "skilltree/app/skilltree.html",
    "skilltree/page.tsx",
    "skilltree/build.py",
    "skilltree/validate_bank.py",
    "skilltree/verify_harness.py",
    "tools/skilltree-content/build.py",
    "tools/skilltree-content/run_gates.py",
    "tools/skilltree-content/write_batch_docs.py",
    "src/App.tsx",
    "CONTRIBUTING.md",
]


class ContentPathTests(unittest.TestCase):
    def test_content_paths(self):
        for path in CONTENT:
            self.assertTrue(run_gates.is_content_path(path), path)

    def test_app_ui_and_build_paths(self):
        for path in NOT_CONTENT:
            self.assertFalse(run_gates.is_content_path(path), path)

    def test_content_only_diff_skips(self):
        run, why = run_gates.decide_browser(CONTENT, None)
        self.assertFalse(run)
        self.assertIn("content-only", why)

    def test_docs_skip_and_js_runs(self):
        self.assertFalse(run_gates.decide_browser(["docs/skill-tree-content-SOP.md", "tools/skilltree-content/reference_allowlist.txt"], None)[0])
        self.assertTrue(run_gates.decide_browser(["docs/notation.md", "public/skilltree/index.html"], None)[0])
        self.assertTrue(run_gates.decide_browser(["public/skilltree/tests/test-content.js"], None)[0])
        self.assertTrue(run_gates.decide_browser(["tools/skilltree-content/run_gates.py"], None)[0])

    def test_reference_gate_scans_every_shell_module(self):
        """The expected names are listed here, not taken from the helper under test."""
        public = os.path.join(reference_gate.ROOT, "public", "skilltree")
        scanned = set(reference_gate.targets())
        self.assertIn(os.path.join(public, "skilltree.js"), scanned)
        self.assertIn(os.path.join(public, "index.html"), scanned)
        for name in ("skilltree-quiz.js", "skilltree-exam.js", "skilltree-scope.js", "skilltree-profile.js"):
            self.assertIn(os.path.join(public, name), scanned)
        modules = [
            name for name in os.listdir(public)
            if name.startswith("skilltree-") and name.endswith(".js")
        ]
        self.assertGreater(len(modules), 1)
        for name in modules:
            self.assertIn(os.path.join(public, name), scanned)

    def test_a_ui_path_runs_the_suite(self):
        run, why = run_gates.decide_browser(
            ["skilltree/bank/bode.json", "public/skilltree/skilltree.js"], None
        )
        self.assertTrue(run)
        self.assertIn("public/skilltree/skilltree.js", why)
        self.assertNotIn("skilltree/bank/bode.json", why)

    def test_build_code_runs_the_suite(self):
        run, why = run_gates.decide_browser(["tools/skilltree-content/build.py"], None)
        self.assertTrue(run)
        self.assertIn("build.py", why)

    def test_bytecode_does_not_force_the_suite(self):
        run, why = run_gates.decide_browser(
            ["skilltree/bank/bode.json", "tools/skilltree-content/__pycache__/banklib.cpython-312.pyc"],
            None,
        )
        self.assertFalse(run)
        self.assertIn("content-only", why)

    def test_empty_diff_skips_and_unknown_diff_runs(self):
        run, why = run_gates.decide_browser([], None)
        self.assertFalse(run)
        self.assertIn("origin/main", why)
        run, why = run_gates.decide_browser(None, None)
        self.assertTrue(run)
        self.assertIn("origin/main", why)

    def test_flags_override_the_classifier(self):
        run, why = run_gates.decide_browser(["public/skilltree/index.html"], "no-browser")
        self.assertFalse(run)
        self.assertIn("--no-browser", why)
        run, why = run_gates.decide_browser(["skilltree/bank/bode.json"], "browser")
        self.assertTrue(run)
        self.assertIn("--browser", why)


if __name__ == "__main__":
    unittest.main()
