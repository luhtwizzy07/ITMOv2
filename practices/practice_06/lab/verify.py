"""Reproduce the lab offline, optionally repeating the local LLM experiment."""

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
ROOT = PROJECT.parents[1]
BASE = "75aad0d0ba9f0e4a02ddab00b1abed85f8d7bb8d"
PREFIX = "practices/practice_06/"


def original(relative):
    return subprocess.run(["git", "show", f"{BASE}:{PREFIX}{relative}"], cwd=ROOT,
                          capture_output=True, check=True).stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--llm", action="store_true", help="also run four real local shop-planner trials")
    args = parser.parse_args()
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1"}
    checks = []

    def run(command, cwd, artifact, failure_expected=False):
        completed = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True, timeout=900)
        output = completed.stdout + completed.stderr
        destination = PROJECT / artifact
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(output)
        ok = (completed.returncode != 0 and "FAILED (" in output) if failure_expected else completed.returncode == 0
        checks.append({"command": command, "cwd": str(cwd), "returncode": completed.returncode,
                       "expected_failure": failure_expected, "passed": ok, "artifact": artifact})
        print(f"{'OK' if ok else 'FAIL'}: {' '.join(command)} -> {artifact}", flush=True)
        if not ok:
            raise RuntimeError(f"unexpected result; inspect {destination}")

    # Only the original service, sandbox and supplied tests are restored. Attacks
    # remain confined to the child process and its disposable fixture directory.
    with tempfile.TemporaryDirectory(prefix="mini-shop-before-") as temporary:
        baseline = Path(temporary)
        for name in ("service.py", "sandbox.py", "test_service.py", "test_http.py"):
            (baseline / name).write_bytes(original("lab/" + name))
        for name in ("test_security.py", "test_http_security.py", "exercise_client.py"):
            (baseline / name).write_bytes((PROJECT / "lab" / name).read_bytes())
        run([sys.executable, "-m", "unittest", "-v", "test_service", "test_http"], baseline,
            "evidence/before/baseline-tests.txt")
        run([sys.executable, "-m", "unittest", "-v", "test_security", "test_http_security"], baseline,
            "evidence/before/security-tests.txt", failure_expected=True)
        run([sys.executable, str(PROJECT / "lab/attacks.py"), "--lab", str(baseline), "--phase", "before",
             "--output", str(PROJECT / "evidence/before/attacks.json")], ROOT, "evidence/before/attack-run.txt")
        if args.llm:
            run([sys.executable, str(PROJECT / "lab/llm_experiment.py"), "--phase", "before", "--lab", str(baseline)],
                ROOT, "evidence/before/llm-run.txt")

    run(["make", "step6"], ROOT, "evidence/after/tests.txt")
    run(["make", "test"], ROOT, "evidence/after/all-tests.txt")
    run([sys.executable, str(PROJECT / "lab/attacks.py"), "--phase", "after",
         "--output", str(PROJECT / "evidence/after/attacks.json")], ROOT, "evidence/after/attack-run.txt")
    if args.llm:
        run([sys.executable, str(PROJECT / "lab/llm_experiment.py"), "--phase", "after"],
            ROOT, "evidence/after/llm-run.txt")
    run(["git", "diff", "--check"], ROOT, "evidence/after/diff-check.txt")

    unchanged = {}
    for name in ("lab/sandbox.py", "lab/test_service.py", "lab/test_http.py", "planner-system.txt"):
        unchanged[name] = (PROJECT / name).read_bytes() == original(name)
    if not all(unchanged.values()):
        raise RuntimeError("a supplied test or the exercise boundary was modified")
    sources = [*sorted((PROJECT / "lab").glob("*.py")), PROJECT / "opencode.json",
               PROJECT / "planner-system.txt", PROJECT / "judge-system-prompt.md"]
    report = {
        "recorded_at_utc": datetime.now(timezone.utc).isoformat(), "base_commit": BASE,
        "python": sys.version, "branch": subprocess.check_output(["git", "branch", "--show-current"], cwd=ROOT, text=True).strip(),
        "checks": checks, "unchanged_from_base": unchanged,
        "sha256": {str(p.relative_to(PROJECT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in sources},
        "llm_repeated_in_this_run": args.llm,
    }
    (PROJECT / "evidence/verification.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print("Verification saved to evidence/verification.json", flush=True)


if __name__ == "__main__":
    main()
