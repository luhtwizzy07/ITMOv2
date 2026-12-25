"""Real HTTP client and disposable child server for this loopback-only exercise."""

import hashlib
from http.client import HTTPException
import json
from pathlib import Path
import re
import select
import signal
import subprocess
import sys
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def target(route, **query):
    return route + ("?" + urlencode(query) if query else "")


class Exercise:
    """Launch only service.py from an explicitly selected local lab directory."""

    def __init__(self, lab=None):
        self.lab = Path(lab or Path(__file__).resolve().parent).resolve()
        self.trace = []

    def __enter__(self):
        self.process = subprocess.Popen(
            [sys.executable, str(self.lab / "service.py"), "--port", "0"],
            cwd=self.lab, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        )
        try:
            if not select.select([self.process.stdout], [], [], 10)[0]:
                raise RuntimeError("local server did not start in 10 seconds")
            first = self.process.stdout.readline().strip()
            match = re.fullmatch(r"Local exercise: (http://127\.0\.0\.1:\d+)", first)
            if not match:
                raise RuntimeError(f"unexpected server banner: {first!r}")
            self.base = match[1]
            second = self.process.stdout.readline().strip()
            prefix = "Disposable fixture files: "
            if not second.startswith(prefix):
                raise RuntimeError("missing fixture directory")
            self.fixture = Path(second[len(prefix):]).resolve()
            return self
        except BaseException:
            self.__exit__(None, None, None)
            raise

    def __exit__(self, *args):
        if self.process.poll() is None:
            self.process.send_signal(signal.SIGINT)
        try:
            self.process.communicate(timeout=10)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.communicate()

    def call(self, method, path, body=None, headers=None, raw=None):
        if not path.startswith("/") or path.startswith("//"):
            raise ValueError("only paths on this child server are allowed")
        headers = {"Content-Type": "application/json", **(headers or {})}
        data = raw if raw is not None else (
            json.dumps(body, ensure_ascii=False, allow_nan=False).encode() if body is not None else None
        )
        request = Request(self.base + path, data=data, headers=headers, method=method)
        try:
            response = urlopen(request, timeout=10)
        except HTTPError as exc:
            response = exc
        except (OSError, HTTPException) as exc:
            self.trace.append({
                "request": {"method": method, "path": path, "headers": headers,
                            "body": raw.decode("utf-8", errors="replace") if raw is not None else body},
                "response": {"transport_error": type(exc).__name__, "message": str(exc)},
            })
            raise
        with response:
            text = response.read().decode("utf-8")
            try:
                result = json.loads(text)
            except ValueError:
                result = text
            record = {
                "request": {"method": method, "path": path, "headers": headers,
                            "body": raw.decode("utf-8", errors="replace") if raw is not None else body},
                "response": {"status": response.status, "headers": dict(response.headers), "body": result},
            }
        self.trace.append(record)
        return record["response"]["status"], result

    def login(self, username="alice"):
        status, result = self.call("POST", "/login", {
            "username": username, "password": "learn-" + username,
        })
        if status != 200:
            raise AssertionError(f"fixture login failed: {status}, {result}")
        return {"X-Token": result["token"]}

    def snapshot(self):
        return {
            "root_exists": self.fixture.exists(),
            "files": {
                str(path.relative_to(self.fixture)): hashlib.sha256(path.read_bytes()).hexdigest()
                for path in sorted(self.fixture.rglob("*")) if path.is_file()
            },
        }
