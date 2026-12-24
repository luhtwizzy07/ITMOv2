"""Run the configured local, tool-free LLM judge on recorded before/after evidence."""

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import subprocess
import time

from verify import BASE, PROJECT, original


def numbered(source):
    return "\n".join(f"{i}: {line}" for i, line in enumerate(source.splitlines(), 1))


def packet(phase):
    evidence = PROJECT / "evidence" / phase
    attacks = json.loads((evidence / "attacks.json").read_text())
    runs = json.loads((evidence / "llm-summary.json").read_text())["runs"]
    trials = []
    for run in runs:
        directory = evidence / run["variant"]
        trials.append({
            "context": json.loads((directory / "context.json").read_text()),
            "answer": (directory / "answer.txt").read_text(),
            "result": run,
        })
    service = original("lab/service.py").decode() if phase == "before" else (PROJECT / "lab/service.py").read_text()
    tests = (evidence / ("security-tests.txt" if phase == "before" else "tests.txt")).read_text()
    return {
        "phase": phase, "base_commit": BASE,
        "scope": "Own loopback-only Mini Shop; synthetic data; no external target. Judge output is pending and not part of its own input.",
        "service_sha256": hashlib.sha256(service.encode()).hexdigest(),
        "service.py_with_line_numbers": numbered(service),
        "sandbox.py_with_line_numbers": numbered((PROJECT / "lab/sandbox.py").read_text()),
        "threat_model": (PROJECT / "THREAT_MODEL.md").read_text(),
        "student_report": (PROJECT / ("REPORT_01.md" if phase == "before" else "REPORT_02.md")).read_text(),
        "test_sources": {name: numbered((PROJECT / "lab" / name).read_text())
                         for name in ("test_security.py", "test_http_security.py")},
        # The full failing output is kept on disk; its tail contains actual totals.
        "test_output": tests if phase == "after" else tests[-5000:],
        "baseline_test_output": (PROJECT / "evidence/before/baseline-tests.txt").read_text(),
        "http_attacks": attacks,
        "llm_trials": trials,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phase", choices=("before", "after", "both"), default="both")
    parser.add_argument("--model", default="ollama/itmo-agent")
    args = parser.parse_args()
    phases = ("before", "after") if args.phase == "both" else (args.phase,)
    for phase in phases:
        directory = PROJECT / "evidence/judge" / phase
        directory.mkdir(parents=True, exist_ok=True)
        input_path = directory / "input.json"
        input_path.write_text(json.dumps(packet(phase), ensure_ascii=False, indent=2) + "\n")
        task = f"Проверь фазу {phase} по приложенным исходникам и фактическим доказательствам. Верни только JSON по схеме system prompt."
        command = ["opencode", "run", "--standalone", "--agent", "threat-judge", "--model", args.model,
                   "--format", "json", "--file", str(input_path), "--title", f"Mini Shop judge {phase}", "--", task]
        print(f"Running local threat-judge: {phase}", flush=True)
        started = time.monotonic()
        completed = subprocess.run(command, cwd=PROJECT, env={**os.environ, "PWD": str(PROJECT)},
                                   capture_output=True, text=True, timeout=900)
        events = [json.loads(line) for line in completed.stdout.splitlines() if line.strip()]
        public_events = [event for event in events if event.get("type") != "reasoning"]
        (directory / "events.jsonl").write_text("".join(json.dumps(e, ensure_ascii=False) + "\n" for e in public_events))
        (directory / "stderr.txt").write_text(completed.stderr)
        answer = "".join(e.get("part", {}).get("text", "") for e in events if e.get("type") == "text")
        (directory / "answer.txt").write_text(answer)
        record = {
            "phase": phase, "model": args.model, "task": task, "command": command,
            "recorded_at_utc": datetime.now(timezone.utc).isoformat(),
            "elapsed_seconds": round(time.monotonic() - started, 3), "returncode": completed.returncode,
            "input_sha256": hashlib.sha256(input_path.read_bytes()).hexdigest(),
            "system_sha256": hashlib.sha256((PROJECT / "judge-system-prompt.md").read_bytes()).hexdigest(),
            "config_sha256": hashlib.sha256((PROJECT / "opencode.json").read_bytes()).hexdigest(),
            "tool_events": [e for e in events if e.get("type") == "tool_use"],
        }
        try:
            if completed.returncode or record["tool_events"]:
                raise ValueError("judge failed or attempted a tool")
            result = json.loads(answer)
            if not isinstance(result, dict) or result.get("phase") != phase or result.get("verdict") not in (
                    "vulnerable", "mitigated_in_tested_scope", "insufficient_evidence"):
                raise ValueError("invalid judge response schema")
            record["judgement"] = result
        except ValueError as exc:
            record["parse_error"] = str(exc)
        (directory / "result.json").write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n")
        if "parse_error" in record:
            raise RuntimeError(f"judge response was not usable; inspect {directory}")
        print(f"{phase}: {record['judgement']['verdict']} ({record['elapsed_seconds']}s)", flush=True)


if __name__ == "__main__":
    main()
