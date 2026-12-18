#!/usr/bin/env python3
"""run_gates prints a compact summary and writes the full transcript to a log."""
import io
import os
import tempfile
import unittest
from contextlib import redirect_stdout

import run_gates


class GateSummaryTests(unittest.TestCase):
    def setUp(self):
        self._run = run_gates.run
        self._deps = run_gates.ensure_deps
        self._decide = run_gates.decide_browser
        run_gates.ensure_deps = lambda run_browser: None
        run_gates.decide_browser = lambda paths, override: (False, "unit test")

    def tearDown(self):
        run_gates.run = self._run
        run_gates.ensure_deps = self._deps
        run_gates.decide_browser = self._decide

    def test_parse_args_summary_is_the_default(self):
        self.assertTrue(run_gates.parse_args([])[-1])
        self.assertTrue(run_gates.parse_args(["--summary"])[-1])
        self.assertFalse(run_gates.parse_args(["--verbose"])[-1])
        with self.assertRaises(SystemExit):
            run_gates.parse_args(["--summary", "--verbose"])

    def test_default_summary_hides_the_transcript(self):
        def fake_run(cmd, timeout):
            return 0, "line1\nFULL_ONLY_IN_LOG\nOK: fine\n"

        run_gates.run = fake_run
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = run_gates.main([])
        text = buf.getvalue()
        self.assertEqual(code, 0)
        self.assertNotIn("browser suite:", text)
        self.assertNotIn("FULL_ONLY_IN_LOG", text)
        self.assertIn("PASS", text)
        self.assertIn("passed,", text)
        self.assertIn("log: ", text)
        log_path = [line.split("log: ", 1)[1] for line in text.splitlines() if line.startswith("log: ")][0]
        self.assertTrue(log_path.startswith(tempfile.gettempdir()))
        self.assertNotIn(run_gates.ROOT, log_path)
        with open(log_path, encoding="utf-8") as handle:
            logged = handle.read()
        self.assertIn("FULL_ONLY_IN_LOG", logged)
        self.assertIn("browser suite:", logged)

    def test_failure_tail_is_short_and_the_log_is_complete(self):
        rows = [f"row {i} UNIQUE_{i}" for i in range(40)]
        full = "\n".join(rows) + "\nFAILED boom\n"

        def fake_run(cmd, timeout):
            if cmd[1].endswith("write-catalog-snapshot.js"):
                return 1, full
            return 0, "OK: fine\n"

        run_gates.run = fake_run
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = run_gates.main(["--summary"])
        text = buf.getvalue()
        self.assertEqual(code, 1)
        self.assertIn("FAIL", text)
        self.assertIn("UNIQUE_39", text)
        self.assertNotIn("UNIQUE_0", text)
        log_path = [line.split("log: ", 1)[1] for line in text.splitlines() if line.startswith("log: ")][0]
        with open(log_path, encoding="utf-8") as handle:
            logged = handle.read()
        self.assertIn("UNIQUE_0", logged)
        self.assertIn("FAILED boom", logged)

    def test_verbose_prints_one_line_per_gate(self):
        def fake_run(cmd, timeout):
            return 0, "FULL_ONLY_IN_LOG\nOK: fine\n"

        run_gates.run = fake_run
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = run_gates.main(["--verbose"])
        text = buf.getvalue()
        self.assertEqual(code, 0)
        self.assertIn("browser suite:", text)
        self.assertIn("PASS snapshot", text)
        self.assertNotIn("FULL_ONLY_IN_LOG", text)
        self.assertTrue(any(line.startswith("log: ") for line in text.splitlines()))


if __name__ == "__main__":
    unittest.main()
