#!/usr/bin/env python3
"""A/B bench runner: alternation, medians, worktree cleanup, and descendant kills."""
import io
import os
import signal
import stat
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import redirect_stdout
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ab_bench  # noqa: E402

ROOT = ab_bench.ROOT


FAKE_BENCH = r"""#!/usr/bin/env python3
import json, os, sys
side = os.environ.get("AB_SIDE", "")
run = int(os.environ.get("AB_RUN", "1"))
log_path = os.environ.get("AB_BENCH_LOG")
if log_path:
    with open(log_path, "a", encoding="utf-8") as handle:
        handle.write(side + " " + str(run) + "\n")
fail_side = os.environ.get("AB_BENCH_FAIL_SIDE")
fail_run = os.environ.get("AB_BENCH_FAIL_RUN")
if fail_side and side == fail_side and (not fail_run or str(run) == fail_run):
    sys.stderr.write("fake bench failed on " + side + "\n")
    sys.exit(1)
# Base samples 11,12,13 and branch samples 4,5,6 when runs=3.
value = (10 if side == "base" else 3) + run
print("median: " + json.dumps({"ms": value, "nested": {"n": value * 2}}))
"""


def worktree_paths():
    out = subprocess.check_output(
        ["git", "worktree", "list", "--porcelain"],
        cwd=ROOT,
        text=True,
    )
    paths = []
    for line in out.splitlines():
        if line.startswith("worktree "):
            paths.append(line[len("worktree ") :])
    return paths


def leftover_ab_worktrees():
    return [path for path in worktree_paths() if "skilltree-ab-" in path]


OWN_SESSION_BENCH = r"""#!/usr/bin/env python3
import os, time
pid_path = os.environ["AB_CHILD_PID"]
child = os.fork()
if child == 0:
    os.setsid()
    tmp_path = pid_path + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as handle:
        handle.write(str(os.getpid()) + " " + str(os.getsid(0)))
    os.replace(tmp_path, pid_path)
    time.sleep(60)
    os._exit(0)
time.sleep(60)
"""


def pid_alive(pid):
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    return True


def wait_for_pid_file(path, timeout_s=8):
    """Wait until `path` holds a PID and a session id.

    The child writes a temp file and renames it, and this poll keeps
    reading until both numbers are present so an empty create cannot
    fail the timeout and signal tests.
    """
    deadline = time.time() + timeout_s
    last = ""
    while time.time() < deadline:
        if os.path.exists(path):
            with open(path, encoding="utf-8") as handle:
                last = handle.read()
            parts = last.split()
            if len(parts) >= 2:
                try:
                    return int(parts[0]), int(parts[1])
                except ValueError:
                    pass
        time.sleep(0.05)
    raise AssertionError("own-session child did not write " + path + ": " + last)


class AbBenchUnitTests(unittest.TestCase):
    def test_resolve_bench_aliases(self):
        self.assertEqual(ab_bench.resolve_bench("boot"), "bench-boot.js")
        self.assertEqual(ab_bench.resolve_bench("render"), "bench-render.js")
        self.assertEqual(ab_bench.resolve_bench("memory"), "bench-memory.js")
        self.assertEqual(ab_bench.resolve_bench("hotspots"), "bench-hotspots.js")
        self.assertEqual(ab_bench.resolve_bench("bench-hotspots.js"), "bench-hotspots.js")
        with self.assertRaises(ValueError):
            ab_bench.resolve_bench("unknown")

    def test_parse_median_line_reads_the_last_median(self):
        text = "run 1: {}\nmedian: {\"ms\": 1}\nmedian: {\"ms\": 9}\n"
        self.assertEqual(ab_bench.parse_median_line(text), {"ms": 9})

    def test_as_text_accepts_bytes_and_missing_streams(self):
        self.assertEqual(ab_bench.as_text(None), "")
        self.assertEqual(ab_bench.as_text(b"median: {}\n"), "median: {}\n")
        self.assertEqual(ab_bench.as_text("ok"), "ok")

    def test_median_value_numbers_and_nested_dicts(self):
        self.assertEqual(ab_bench.median_value([3, 1, 2]), 2)
        self.assertEqual(ab_bench.median_value([1, 2, 3, 4]), 2.5)
        nested = ab_bench.median_value(
            [{"ms": 3, "nested": {"n": 6}}, {"ms": 1, "nested": {"n": 2}}, {"ms": 2, "nested": {"n": 4}}]
        )
        self.assertEqual(nested, {"ms": 2, "nested": {"n": 4}})


class AbBenchRunTests(unittest.TestCase):
    def setUp(self):
        self._tmpdir = tempfile.TemporaryDirectory()
        self.fake = os.path.join(self._tmpdir.name, "fake_bench.py")
        with open(self.fake, "w", encoding="utf-8") as handle:
            handle.write(FAKE_BENCH)
        os.chmod(self.fake, os.stat(self.fake).st_mode | stat.S_IEXEC)
        self.log_path = os.path.join(self._tmpdir.name, "order.log")
        self._old_cmd = os.environ.get("AB_BENCH_CMD")
        self._old_log = os.environ.get("AB_BENCH_LOG")
        self._old_fail_side = os.environ.get("AB_BENCH_FAIL_SIDE")
        self._old_fail_run = os.environ.get("AB_BENCH_FAIL_RUN")
        self._old_timeout = os.environ.get("AB_BENCH_TIMEOUT_S")
        self._old_child_pid = os.environ.get("AB_CHILD_PID")
        os.environ["AB_BENCH_CMD"] = sys.executable + " " + self.fake
        os.environ["AB_BENCH_LOG"] = self.log_path
        os.environ.pop("AB_BENCH_FAIL_SIDE", None)
        os.environ.pop("AB_BENCH_FAIL_RUN", None)
        self.head = subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=ROOT, text=True
        ).strip()

    def tearDown(self):
        def restore(name, value):
            if value is None:
                os.environ.pop(name, None)
            else:
                os.environ[name] = value

        restore("AB_BENCH_CMD", self._old_cmd)
        restore("AB_BENCH_LOG", self._old_log)
        restore("AB_BENCH_FAIL_SIDE", self._old_fail_side)
        restore("AB_BENCH_FAIL_RUN", self._old_fail_run)
        restore("AB_BENCH_TIMEOUT_S", self._old_timeout)
        restore("AB_CHILD_PID", self._old_child_pid)
        self._tmpdir.cleanup()
        self.assertEqual(leftover_ab_worktrees(), [], "A/B worktree leaked")

    def test_alternates_runs_prints_medians_and_cleans_up(self):
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = ab_bench.main([self.head, "boot", "--runs", "3"])
        self.assertEqual(code, 0, buf.getvalue())
        text = buf.getvalue()
        self.assertIn("base run 1:", text)
        self.assertIn("branch run 1:", text)
        self.assertIn("base run 3:", text)
        self.assertIn("branch run 3:", text)
        self.assertIn('base median: {"ms":12,"nested":{"n":24}}', text)
        self.assertIn('branch median: {"ms":5,"nested":{"n":10}}', text)
        with open(self.log_path, encoding="utf-8") as handle:
            order = [line.strip() for line in handle if line.strip()]
        self.assertEqual(
            order,
            ["base 1", "branch 1", "base 2", "branch 2", "base 3", "branch 3"],
        )
        self.assertEqual(leftover_ab_worktrees(), [])

    def test_cleans_up_the_worktree_when_a_bench_fails(self):
        os.environ["AB_BENCH_FAIL_SIDE"] = "branch"
        os.environ["AB_BENCH_FAIL_RUN"] = "1"
        buf = io.StringIO()
        err = io.StringIO()
        with redirect_stdout(buf), mock.patch("sys.stderr", err):
            code = ab_bench.main([self.head, "render", "--runs", "2"])
        self.assertEqual(code, 1)
        self.assertIn("branch run 1 failed", err.getvalue())
        self.assertEqual(leftover_ab_worktrees(), [])

    def test_bench_timeout_fails_the_run_and_cleans_up(self):
        os.environ["AB_BENCH_CMD"] = sys.executable + " -c 'import time; time.sleep(30)'"
        os.environ["AB_BENCH_TIMEOUT_S"] = "1"
        buf = io.StringIO()
        err = io.StringIO()
        with redirect_stdout(buf), mock.patch("sys.stderr", err):
            code = ab_bench.main([self.head, "boot", "--runs", "1"])
        self.assertEqual(code, 1)
        self.assertIn("timed out", err.getvalue())
        self.assertEqual(leftover_ab_worktrees(), [])
        os.environ.pop("AB_BENCH_TIMEOUT_S", None)

    def test_timeout_kills_descendant_processes(self):
        pid_path = os.path.join(self._tmpdir.name, "child.pid")
        os.environ["AB_CHILD_PID"] = pid_path
        os.environ["AB_BENCH_CMD"] = (
            "sleep 30 & echo $! > \"$AB_CHILD_PID\"; wait"
        )
        os.environ["AB_BENCH_TIMEOUT_S"] = "1"
        buf = io.StringIO()
        err = io.StringIO()
        with redirect_stdout(buf), mock.patch("sys.stderr", err):
            code = ab_bench.main([self.head, "boot", "--runs", "1"])
        self.assertEqual(code, 1)
        self.assertIn("timed out", err.getvalue())
        with open(pid_path, encoding="utf-8") as handle:
            child_pid = int(handle.read().strip())
        alive = True
        try:
            os.kill(child_pid, 0)
        except OSError:
            alive = False
        self.assertFalse(alive, "timed-out bench left descendant pid %d" % child_pid)
        self.assertEqual(leftover_ab_worktrees(), [])

    def test_descendant_pids_includes_a_child_in_its_own_session(self):
        pid_path = os.path.join(self._tmpdir.name, "tree-child.pid")
        script = os.path.join(self._tmpdir.name, "own_session_bench.py")
        with open(script, "w", encoding="utf-8") as handle:
            handle.write(OWN_SESSION_BENCH)
        env = os.environ.copy()
        env["AB_CHILD_PID"] = pid_path
        parent = subprocess.Popen(
            [sys.executable, script],
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            child_pid, child_sid = wait_for_pid_file(pid_path)
            self.assertEqual(child_sid, child_pid, "child must start its own session")
            found = ab_bench.descendant_pids(parent.pid)
            self.assertIn(child_pid, found)
        finally:
            if parent.poll() is None:
                ab_bench.kill_process_group(parent)
                parent.wait(timeout=5)

    def test_timeout_kills_a_child_that_started_its_own_session(self):
        pid_path = os.path.join(self._tmpdir.name, "own-session-timeout.pid")
        script = os.path.join(self._tmpdir.name, "own_session_timeout.py")
        with open(script, "w", encoding="utf-8") as handle:
            handle.write(OWN_SESSION_BENCH)
        os.environ["AB_CHILD_PID"] = pid_path
        os.environ["AB_BENCH_CMD"] = sys.executable + " " + script
        os.environ["AB_BENCH_TIMEOUT_S"] = "1"
        buf = io.StringIO()
        err = io.StringIO()
        with redirect_stdout(buf), mock.patch("sys.stderr", err):
            code = ab_bench.main([self.head, "boot", "--runs", "1"])
        self.assertEqual(code, 1)
        self.assertIn("timed out", err.getvalue())
        child_pid, child_sid = wait_for_pid_file(pid_path)
        self.assertEqual(child_sid, child_pid)
        self.assertFalse(
            pid_alive(child_pid),
            "timed-out bench left own-session pid %d" % child_pid,
        )
        self.assertEqual(leftover_ab_worktrees(), [])

    def _run_until_own_session_child(self, pid_name):
        pid_path = os.path.join(self._tmpdir.name, pid_name)
        script = os.path.join(self._tmpdir.name, pid_name + ".py")
        with open(script, "w", encoding="utf-8") as handle:
            handle.write(OWN_SESSION_BENCH)
        env = os.environ.copy()
        env["AB_CHILD_PID"] = pid_path
        env["AB_BENCH_CMD"] = sys.executable + " " + script
        env["AB_BENCH_TIMEOUT_S"] = "30"
        runner = subprocess.Popen(
            [sys.executable, os.path.join(os.path.dirname(ab_bench.__file__), "ab_bench.py"),
             self.head, "boot", "--runs", "1"],
            cwd=ROOT,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        child_pid, child_sid = wait_for_pid_file(pid_path)
        self.assertEqual(child_sid, child_pid)
        return runner, child_pid

    def test_sigint_kills_a_child_that_started_its_own_session(self):
        runner, child_pid = self._run_until_own_session_child("own-session-sigint.pid")
        runner.send_signal(signal.SIGINT)
        runner.communicate(timeout=10)
        self.assertFalse(
            pid_alive(child_pid),
            "SIGINT left own-session pid %d" % child_pid,
        )
        self.assertEqual(leftover_ab_worktrees(), [])

    def test_sigterm_kills_a_child_that_started_its_own_session(self):
        runner, child_pid = self._run_until_own_session_child("own-session-sigterm.pid")
        runner.send_signal(signal.SIGTERM)
        runner.communicate(timeout=10)
        self.assertFalse(
            pid_alive(child_pid),
            "SIGTERM left own-session pid %d" % child_pid,
        )
        self.assertEqual(leftover_ab_worktrees(), [])

    def test_sigint_kills_the_isolated_bench(self):
        pid_path = os.path.join(self._tmpdir.name, "sigint-child.pid")
        env = os.environ.copy()
        env["AB_CHILD_PID"] = pid_path
        env["AB_BENCH_CMD"] = "sleep 30 & echo $! > \"$AB_CHILD_PID\"; wait"
        env["AB_BENCH_TIMEOUT_S"] = "30"
        runner = subprocess.Popen(
            [sys.executable, os.path.join(os.path.dirname(ab_bench.__file__), "ab_bench.py"),
             self.head, "boot", "--runs", "1"],
            cwd=ROOT,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        deadline = time.time() + 8
        while time.time() < deadline and not os.path.exists(pid_path):
            time.sleep(0.05)
        self.assertTrue(os.path.exists(pid_path), "bench descendant did not start")
        runner.send_signal(signal.SIGINT)
        runner.communicate(timeout=10)
        with open(pid_path, encoding="utf-8") as handle:
            child_pid = int(handle.read().strip())
        alive = True
        try:
            os.kill(child_pid, 0)
        except OSError:
            alive = False
        self.assertFalse(alive, "SIGINT left descendant pid %d" % child_pid)
        self.assertEqual(leftover_ab_worktrees(), [])

    def test_second_call_after_success_still_alternates(self):
        first = io.StringIO()
        with redirect_stdout(first):
            self.assertEqual(ab_bench.main([self.head, "memory", "--runs", "1"]), 0)
        os.remove(self.log_path)
        second = io.StringIO()
        with redirect_stdout(second):
            self.assertEqual(ab_bench.main([self.head, "hotspots", "--runs", "1"]), 0)
        with open(self.log_path, encoding="utf-8") as handle:
            order = [line.strip() for line in handle if line.strip()]
        self.assertEqual(order, ["base 1", "branch 1"])
        self.assertEqual(leftover_ab_worktrees(), [])


if __name__ == "__main__":
    unittest.main()
