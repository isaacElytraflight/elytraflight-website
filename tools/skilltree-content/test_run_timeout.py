#!/usr/bin/env python3
"""Timeout reporting for run_gates.run. Does not execute the gate pipeline."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run_gates  # noqa: E402


class RunTimeoutTests(unittest.TestCase):
    def test_timeout_is_a_failed_puppeteer_result(self):
        code, text = run_gates.run(
            [sys.executable, "-c", "import time; time.sleep(30)"],
            0.4,
        )
        self.assertNotEqual(code, 0)
        self.assertIn("puppeteer TIMEOUT", text)
        self.assertEqual(run_gates.one_line(text), "puppeteer TIMEOUT")


if __name__ == "__main__":
    unittest.main()
