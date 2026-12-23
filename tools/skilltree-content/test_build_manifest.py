#!/usr/bin/env python3
"""Manifest timestamp: unchanged content keeps `generated`; a change updates it."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
import build  # noqa: E402

MANIFEST = Path(ROOT) / "public" / "skilltree" / "manifest.json"


class ManifestTimestampTests(unittest.TestCase):
    def test_unchanged_content_keeps_the_previous_timestamp(self):
        previous = {
            "version": 1,
            "generated": "2026-01-01T00:00:00.000000Z",
            "skills": {"file": "skills.abcd1234.json", "hash": "abcd1234"},
        }
        new_manifest = {
            "version": 1,
            "generated": "",
            "skills": {"file": "skills.abcd1234.json", "hash": "abcd1234"},
        }
        kept = build.choose_generated_timestamp(
            json.dumps(previous), new_manifest, "2026-12-23T00:00:00.000000Z"
        )
        self.assertEqual(kept, "2026-01-01T00:00:00.000000Z")

    def test_int_round_keys_match_the_committed_string_keys(self):
        previous = {
            "version": 1,
            "generated": "2026-01-01T00:00:00.000000Z",
            "banks": {"ac-power": {"rounds": {"1": 3, "2": 3}}},
        }
        new_manifest = {
            "version": 1,
            "generated": "",
            "banks": {"ac-power": {"rounds": {1: 3, 2: 3}}},
        }
        kept = build.choose_generated_timestamp(
            json.dumps(previous), new_manifest, "2026-12-23T00:00:00.000000Z"
        )
        self.assertEqual(kept, "2026-01-01T00:00:00.000000Z")

    def test_content_change_writes_a_new_timestamp(self):
        previous = {
            "version": 1,
            "generated": "2026-01-01T00:00:00.000000Z",
            "skills": {"file": "skills.abcd1234.json", "hash": "abcd1234"},
        }
        new_manifest = {
            "version": 1,
            "generated": "",
            "skills": {"file": "skills.ffff0000.json", "hash": "ffff0000"},
        }
        now_iso = "2026-12-23T00:00:00.000000Z"
        got = build.choose_generated_timestamp(json.dumps(previous), new_manifest, now_iso)
        self.assertEqual(got, now_iso)

    def test_write_manifest_skips_an_identical_rewrite(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "manifest.json"
            original = {
                "version": 1,
                "generated": "2026-01-01T00:00:00.000000Z",
                "skills": {"hash": "abcd1234"},
            }
            path.write_text(json.dumps(original, indent=2, ensure_ascii=False), encoding="utf-8")
            before = path.read_bytes()
            stamp = build.write_manifest(
                path,
                {"version": 1, "generated": "", "skills": {"hash": "abcd1234"}},
            )
            self.assertEqual(stamp, "2026-01-01T00:00:00.000000Z")
            self.assertEqual(path.read_bytes(), before)

    def test_write_manifest_updates_generated_when_hashes_change(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "manifest.json"
            original = {
                "version": 1,
                "generated": "2026-01-01T00:00:00.000000Z",
                "skills": {"hash": "abcd1234"},
            }
            path.write_text(json.dumps(original, indent=2, ensure_ascii=False), encoding="utf-8")
            stamp = build.write_manifest(
                path,
                {"version": 1, "generated": "", "skills": {"hash": "ffff0000"}},
            )
            written = json.loads(path.read_text(encoding="utf-8"))
            self.assertNotEqual(stamp, "2026-01-01T00:00:00.000000Z")
            self.assertEqual(written["generated"], stamp)
            self.assertEqual(written["skills"]["hash"], "ffff0000")

    def test_build_py_leaves_an_unchanged_manifest_untouched(self):
        before = MANIFEST.read_bytes()
        proc = subprocess.run(
            [sys.executable, os.path.join(HERE, "build.py")],
            cwd=ROOT,
            text=True,
            capture_output=True,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertEqual(MANIFEST.read_bytes(), before)
        dirty = subprocess.check_output(
            ["git", "status", "--porcelain", "--", "public/skilltree/manifest.json"],
            cwd=ROOT,
            text=True,
        )
        self.assertEqual(dirty, "")


if __name__ == "__main__":
    unittest.main()
