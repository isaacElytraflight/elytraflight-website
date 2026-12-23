#!/usr/bin/env python3
"""Alternate a Skill Tree bench between a base SHA and the current branch.

  python3 tools/skilltree-content/ab_bench.py <base-sha> <bench> [--runs N]

`bench` is boot, render, memory, hotspots, or a bench-*.js filename.
The runner checks out `base-sha` in a temporary git worktree, links
`public/skilltree/tests/node_modules` from this checkout, then runs the
bench N times on each side, alternating base then branch. It prints every
run and the median of those runs for both sides. The worktree is removed
when the command finishes, including after a failed bench or a signal.

When the base SHA does not yet contain the named bench (a new harness on
this branch), the current bench script and bench-serve.js are copied into
the worktree so both sides use the same measurement code against each
side's served files.

AB_BENCH_CMD replaces the node bench launch. Tests set it. Agents leave it
unset. The command runs with cwd at the side's repository root and with
AB_SIDE, AB_RUN, and AB_BENCH in the environment. It must print a
`median: <json>` line, matching the committed benches' --median output.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TESTS_REL = os.path.join("public", "skilltree", "tests")
NODE_MODULES_REL = os.path.join(TESTS_REL, "node_modules")
_CURRENT_BENCH = None

BENCH_FILES = {
    "boot": "bench-boot.js",
    "bench-boot": "bench-boot.js",
    "bench-boot.js": "bench-boot.js",
    "render": "bench-render.js",
    "bench-render": "bench-render.js",
    "bench-render.js": "bench-render.js",
    "memory": "bench-memory.js",
    "bench-memory": "bench-memory.js",
    "bench-memory.js": "bench-memory.js",
    "hotspots": "bench-hotspots.js",
    "bench-hotspots": "bench-hotspots.js",
    "bench-hotspots.js": "bench-hotspots.js",
}

DEFAULT_RUNS = 3
# Hard cap per bench invocation so a wedged Chrome close cannot stall the
# comparison. Hot-spot's own limit is 180s; the others finish well under this.
BENCH_TIMEOUT_S = {
    "bench-boot.js": 180,
    "bench-render.js": 180,
    "bench-memory.js": 300,
    "bench-hotspots.js": 200,
}


def resolve_bench(name):
    """Map a bench alias to its filename under public/skilltree/tests.

    Inputs: a short name (`boot`) or a bench-*.js filename.
    Result: the filename. Raises ValueError for an unknown name.
    """
    key = (name or "").strip()
    if key in BENCH_FILES:
        return BENCH_FILES[key]
    raise ValueError(
        "unknown bench %r; use boot, render, memory, or hotspots" % (name,)
    )


def parse_median_line(text):
    """Read the last `median: <json>` line from a bench transcript.

    Inputs: combined stdout and stderr from one bench run.
    Result: the parsed JSON value. Raises ValueError when no median line exists.
    """
    found = None
    for line in (text or "").splitlines():
        stripped = line.strip()
        if stripped.startswith("median:"):
            found = stripped[len("median:") :].strip()
    if found is None:
        raise ValueError("bench output has no median: line")
    return json.loads(found)


def median_value(values):
    """Median of a list of numbers, or a per-key median of dicts.

    Inputs: a non-empty list of ints, floats, or dicts with the same keys.
    Result: a number, or a dict of medians. Nested dicts recurse. Other
    types return the middle sample after sorting numbers, or the first
    sample when the values are not numeric.
    """
    if not values:
        raise ValueError("median of an empty list")
    first = values[0]
    if isinstance(first, dict):
        keys = list(first.keys())
        out = {}
        for key in keys:
            out[key] = median_value([row[key] for row in values])
        return out
    if isinstance(first, bool) or not isinstance(first, (int, float)):
        return first
    ordered = sorted(values)
    mid = len(ordered) // 2
    if len(ordered) % 2 == 1:
        return ordered[mid]
    return (ordered[mid - 1] + ordered[mid]) / 2


def parse_args(argv):
    """Parse CLI arguments for the A/B runner.

    Inputs: argument list without the program name.
    Result: (base_sha, bench_file, runs).
    """
    parser = argparse.ArgumentParser(
        description="Alternate a Skill Tree bench between a base SHA and this branch."
    )
    parser.add_argument("base_sha", help="commit to check out as the base side")
    parser.add_argument("bench", help="boot, render, memory, hotspots, or bench-*.js")
    parser.add_argument(
        "--runs",
        type=int,
        default=DEFAULT_RUNS,
        help="runs per side (default %d)" % DEFAULT_RUNS,
    )
    args = parser.parse_args(argv)
    if args.runs < 1:
        parser.error("--runs must be at least 1")
    return args.base_sha, resolve_bench(args.bench), args.runs


class Worktree:
    """Temporary detached worktree for the base SHA, removed on close."""

    def __init__(self, repo, sha):
        self.repo = repo
        self.sha = sha
        self.parent = None
        self.path = None
        self._closed = False

    def open(self):
        """Create the worktree and link this checkout's tests/node_modules."""
        self.parent = tempfile.mkdtemp(prefix="skilltree-ab-")
        self.path = os.path.join(self.parent, "base")
        subprocess.run(
            ["git", "worktree", "add", "--detach", self.path, self.sha],
            cwd=self.repo,
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        self._link_node_modules()
        return self.path

    def _link_node_modules(self):
        src = os.path.join(self.repo, NODE_MODULES_REL)
        dest = os.path.join(self.path, NODE_MODULES_REL)
        if not os.path.isdir(src):
            raise RuntimeError(
                "missing %s; install puppeteer-core in public/skilltree/tests first"
                % NODE_MODULES_REL
            )
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        if os.path.islink(dest) or os.path.isfile(dest):
            os.remove(dest)
        elif os.path.isdir(dest):
            shutil.rmtree(dest)
        os.symlink(src, dest)

    def close(self):
        """Remove the worktree and its temp directory. Safe to call twice."""
        if self._closed:
            return
        self._closed = True
        if self.path and os.path.isdir(self.path):
            subprocess.run(
                ["git", "worktree", "remove", "--force", self.path],
                cwd=self.repo,
                check=False,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
        if self.parent and os.path.isdir(self.parent):
            shutil.rmtree(self.parent, ignore_errors=True)
        subprocess.run(
            ["git", "worktree", "prune"],
            cwd=self.repo,
            check=False,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )


def ensure_bench_in_worktree(repo, worktree, bench_file):
    """Copy the current bench into the worktree when the base SHA lacks it.

    Inputs: this checkout, the base worktree path, and the bench filename.
    Result: None. The worktree then has the same harness as this branch.
    """
    dest = os.path.join(worktree, TESTS_REL, bench_file)
    src = os.path.join(repo, TESTS_REL, bench_file)
    if os.path.isfile(dest):
        return
    if not os.path.isfile(src):
        raise RuntimeError("bench script missing: " + src)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.copy2(src, dest)
    serve_name = "bench-serve.js"
    serve_dest = os.path.join(worktree, TESTS_REL, serve_name)
    serve_src = os.path.join(repo, TESTS_REL, serve_name)
    if not os.path.isfile(serve_dest) and os.path.isfile(serve_src):
        shutil.copy2(serve_src, serve_dest)


def as_text(value):
    """Decode subprocess output that may be str, bytes, or missing."""
    if value is None:
        return ""
    if isinstance(value, bytes):
        return value.decode("utf-8", "replace")
    return str(value)


def _stat_ppid(pid):
    """Parent PID from `/proc/<pid>/stat`, or None if the process is gone.

    `comm` can contain spaces and parentheses, so the parent is the field
    after the last `)`.
    """
    try:
        with open("/proc/%d/stat" % pid, encoding="utf-8") as handle:
            stat = handle.read()
    except OSError:
        return None
    rparen = stat.rfind(")")
    if rparen < 0:
        return None
    fields = stat[rparen + 2 :].split()
    if len(fields) < 2:
        return None
    try:
        return int(fields[1])
    except ValueError:
        return None


def descendant_pids(root_pid):
    """Every descendant of `root_pid`, including children in a new session.

    Puppeteer starts Chrome with its own session, so a process-group kill
    of the Node bench leaves Chrome running. Walk `/proc` by parent PID
    before the bench is killed; after that, those children reparent to init.

    Inputs: the bench process id.
    Result: descendant PIDs, deepest first so leaves die before parents.
    """
    by_parent = {}
    try:
        names = os.listdir("/proc")
    except OSError:
        return []
    for name in names:
        if not name.isdigit():
            continue
        pid = int(name)
        ppid = _stat_ppid(pid)
        if ppid is None:
            continue
        by_parent.setdefault(ppid, []).append(pid)
    ordered = []
    stack = list(by_parent.get(root_pid, []))
    seen = set()
    while stack:
        pid = stack.pop()
        if pid in seen or pid == root_pid:
            continue
        seen.add(pid)
        ordered.append(pid)
        stack.extend(by_parent.get(pid, []))
    ordered.reverse()
    return ordered


def _kill_pid(pid):
    """SIGKILL one process and the process group it belongs to.

    Inputs: a descendant PID. Result: none. Missing PIDs are ignored.
    The runner's own process group is left alone. `killpg` takes a group
    id, so this reads `getpgid` before the process disappears.
    """
    if pid is None or pid <= 1:
        return
    pgid = None
    try:
        pgid = os.getpgid(pid)
    except OSError:
        pgid = None
    try:
        os.kill(pid, signal.SIGKILL)
    except OSError:
        pass
    if pgid is None or pgid <= 1 or pgid == os.getpgrp():
        return
    try:
        os.killpg(pgid, signal.SIGKILL)
    except OSError:
        pass


def kill_process_group(proc):
    """SIGKILL `proc`, its session, and descendants that started their own.

    Collect descendants from `/proc` first. Chrome is not in the Node
    bench's process group, so `killpg` alone leaves headless Chrome alive.

    Inputs: a Popen started with start_new_session=True.
    Result: none. Missing processes are ignored.
    """
    if proc is None:
        return
    descendants = descendant_pids(proc.pid)
    for pid in descendants:
        _kill_pid(pid)
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except OSError:
        try:
            proc.kill()
        except OSError:
            pass
    for pid in descendants:
        _kill_pid(pid)


def stop_current_bench():
    """Kill the bench tree that is running now, if any.

    Used by the SIGINT/SIGTERM handler: `start_new_session` keeps Ctrl+C
    from reaching Node, so the runner must kill that tree itself.
    """
    proc = _CURRENT_BENCH
    if proc is not None and proc.poll() is None:
        kill_process_group(proc)


def run_bench(cwd, bench_file, side, run_index):
    """Run one bench in `cwd` and return its parsed median JSON.

    Inputs: repository root for that side, bench filename, side label, run number.
    Result: parsed median value. Raises RuntimeError when the bench fails.
    A timeout kills the bench tree, including Chrome in its own session.
    """
    env = os.environ.copy()
    env["AB_SIDE"] = side
    env["AB_RUN"] = str(run_index)
    env["AB_BENCH"] = bench_file
    override = env.get("AB_BENCH_CMD")
    timeout_s = int(env.get("AB_BENCH_TIMEOUT_S") or BENCH_TIMEOUT_S.get(bench_file, 180))
    if override:
        cmd = override
        use_shell = True
    else:
        cmd = ["node", os.path.join(cwd, TESTS_REL, bench_file), "--median"]
        use_shell = False
    global _CURRENT_BENCH
    proc = subprocess.Popen(
        cmd,
        cwd=cwd,
        env=env,
        shell=use_shell,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        start_new_session=True,
    )
    _CURRENT_BENCH = proc
    try:
        try:
            stdout, stderr = proc.communicate(timeout=timeout_s)
        except subprocess.TimeoutExpired:
            kill_process_group(proc)
            try:
                stdout, stderr = proc.communicate(timeout=5)
            except subprocess.TimeoutExpired:
                stdout, stderr = "", ""
            text = (as_text(stdout) + as_text(stderr)).strip()
            raise RuntimeError(
                "%s run %d timed out after %ds\n%s" % (side, run_index, timeout_s, text)
            )
    finally:
        if _CURRENT_BENCH is proc:
            _CURRENT_BENCH = None
    text = as_text(stdout) + as_text(stderr)
    if proc.returncode != 0:
        raise RuntimeError(
            "%s run %d failed (exit %d):\n%s" % (side, run_index, proc.returncode, text)
        )
    try:
        return parse_median_line(text)
    except (ValueError, json.JSONDecodeError) as err:
        raise RuntimeError(
            "%s run %d: %s\n%s" % (side, run_index, err, text)
        ) from err


def format_sample(value):
    """JSON for one printed sample, with sorted keys for stable diffs."""
    return json.dumps(value, sort_keys=True, separators=(",", ":"))


def run_ab(repo, base_sha, bench_file, runs, printer=print):
    """Alternate `runs` bench samples on base and branch, then print medians.

    Inputs: repo root, base SHA, bench filename, runs per side, print function.
    Result: 0 on success. Always removes the base worktree.
    """
    tree = Worktree(repo, base_sha)
    previous_int = signal.getsignal(signal.SIGINT)
    previous_term = signal.getsignal(signal.SIGTERM)

    def _stop(signum, _frame):
        stop_current_bench()
        tree.close()
        raise SystemExit(128 + signum)

    signal.signal(signal.SIGINT, _stop)
    signal.signal(signal.SIGTERM, _stop)
    try:
        base_path = tree.open()
        ensure_bench_in_worktree(repo, base_path, bench_file)
        branch_samples = []
        base_samples = []
        for index in range(1, runs + 1):
            base_value = run_bench(base_path, bench_file, "base", index)
            base_samples.append(base_value)
            printer("base run %d: %s" % (index, format_sample(base_value)))
            branch_value = run_bench(repo, bench_file, "branch", index)
            branch_samples.append(branch_value)
            printer("branch run %d: %s" % (index, format_sample(branch_value)))
        printer("base median: %s" % format_sample(median_value(base_samples)))
        printer("branch median: %s" % format_sample(median_value(branch_samples)))
        return 0
    finally:
        stop_current_bench()
        signal.signal(signal.SIGINT, previous_int)
        signal.signal(signal.SIGTERM, previous_term)
        tree.close()


def main(argv=None):
    if argv is None:
        argv = sys.argv[1:]
    try:
        base_sha, bench_file, runs = parse_args(argv)
    except ValueError as err:
        print(str(err), file=sys.stderr)
        return 2
    try:
        return run_ab(ROOT, base_sha, bench_file, runs)
    except subprocess.CalledProcessError as err:
        detail = (err.stderr or err.stdout or str(err)).strip()
        print("ab_bench: git worktree failed: %s" % detail, file=sys.stderr)
        return 1
    except Exception as err:
        print("ab_bench: %s" % err, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
