"""Local, single-process HTTP adapter for the existing Notify Mini service."""

import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
from pathlib import Path
import re
import socket
from urllib.parse import urlsplit

import service


STATIC_ROOT = Path(__file__).resolve().parent / "static"
STATIC_ROUTES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/favicon.svg": ("favicon.svg", "image/svg+xml"),
}
API_ROUTE = "/api/subscribers"
EXPORT_ROUTE = "/api/subscribers/export"
UNSUBSCRIBE_ROUTE = "/api/unsubscribe"
MAX_BODY_BYTES = 8192
READ_TIMEOUT_SECONDS = 5
ERRORS = {
    "empty_name": (400, "Имя не должно быть пустым"),
    "invalid_name": (400, "Имя должно быть строкой"),
    "invalid_request": (400, "Некорректный запрос"),
    "invalid_json": (400, "Некорректный JSON"),
    "unsupported_media_type": (415, "Используйте application/json"),
    "request_too_large": (413, "Запрос слишком большой"),
    "not_found": (404, "Страница не найдена"),
    "method_not_allowed": (405, "Метод не поддерживается"),
    "internal_error": (500, "Не удалось выполнить запрос"),
}


def _reject_constant(value: str) -> None:
    raise ValueError(f"non-standard JSON constant: {value}")


class SubscriptionHandler(BaseHTTPRequestHandler):
    """Serve an explicit resource allowlist and the frozen subscription API."""

    protocol_version = "HTTP/1.1"

    def setup(self) -> None:
        self.request.settimeout(READ_TIMEOUT_SECONDS)
        super().setup()

    def log_message(self, format: str, *args: object) -> None:
        """Keep routine access logs out of the interactive demo and test output."""

    def do_GET(self) -> None:
        self._dispatch()

    def do_POST(self) -> None:
        self._dispatch()

    def __getattr__(self, name: str):
        if name.startswith("do_"):
            return self._dispatch
        raise AttributeError(name)

    def _write(self, status: int, content_type: str | None, body: bytes,
               allow: str | None = None, *, disposition: str | None = None) -> None:
        self.close_connection = True
        self.send_response(status)
        if status != 204:
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(body)))
            if disposition is not None:
                self.send_header("Content-Disposition", disposition)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        if allow is not None:
            self.send_header("Allow", allow)
        self.end_headers()
        if status != 204 and self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, status: int, data: dict, allow: str | None = None) -> None:
        body = json.dumps(data, ensure_ascii=True).encode("utf-8")
        self._write(status, "application/json; charset=utf-8", body, allow)

    def _error(self, code: str, message: str | None = None, allow: str | None = None) -> None:
        status, default_message = ERRORS[code]
        self._json(status, {"error": {"code": code, "message": message or default_message}}, allow)

    def _dispatch(self) -> None:
        try:
            path = urlsplit(self.path).path
            if path == EXPORT_ROUTE:
                if self.command != "GET":
                    self._error("method_not_allowed", allow="GET")
                    return
                body = service.export_subscribers()
                if body:
                    self._write(200, "text/plain; charset=utf-8", body,
                                disposition='attachment; filename="subscribers.txt"')
                else:
                    self._write(204, None, b"")
            elif path in (API_ROUTE, UNSUBSCRIBE_ROUTE):
                if self.command == "GET" and path == API_ROUTE:
                    self._json(200, {"subscribers": service.list_subscribers()})
                elif self.command == "POST":
                    self._change_subscription(unsubscribe=path == UNSUBSCRIBE_ROUTE)
                else:
                    allowed = "GET, POST" if path == API_ROUTE else "POST"
                    self._error("method_not_allowed", allow=allowed)
            elif path in STATIC_ROUTES:
                if self.command != "GET":
                    self._error("method_not_allowed", allow="GET")
                    return
                filename, content_type = STATIC_ROUTES[path]
                try:
                    body = (STATIC_ROOT / filename).read_bytes()
                except FileNotFoundError:
                    self._error("not_found")
                    return
                self._write(200, content_type, body)
            else:
                self._error("not_found")
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True
        except Exception:
            self._error("internal_error")

    def _change_subscription(self, *, unsubscribe: bool) -> None:
        lengths = self.headers.get_all("Content-Length", [])
        if (
            self.headers.get_all("Transfer-Encoding")
            or len(lengths) != 1
            or re.fullmatch(r"[0-9]+", lengths[0].strip()) is None
        ):
            self._error("invalid_request")
            return
        digits = lengths[0].strip().lstrip("0") or "0"
        if len(digits) > len(str(MAX_BODY_BYTES)):
            self._error("request_too_large")
            return
        length = int(digits)
        if length > MAX_BODY_BYTES:
            self._error("request_too_large")
            return
        if self.headers.get_content_type().lower() != "application/json":
            self._error("unsupported_media_type")
            return
        try:
            body = self.rfile.read(length)
        except (socket.timeout, OSError):
            self._error("invalid_request")
            return
        if len(body) != length:
            self._error("invalid_request")
            return
        try:
            data = json.loads(body.decode("utf-8"), parse_constant=_reject_constant)
        except (UnicodeDecodeError, ValueError, RecursionError):
            self._error("invalid_json")
            return
        if not isinstance(data, dict):
            self._error("invalid_request", "Ожидается JSON-объект")
            return
        if not isinstance(data.get("name"), str):
            self._error("invalid_name")
            return
        try:
            change = service.unsubscribe if unsubscribe else service.subscribe
            result = change(data["name"])
        except ValueError:
            self._error("empty_name")
            return
        self._json(200, {**result, "subscribers": service.list_subscribers()})


def create_server(host: str = "127.0.0.1", port: int = 8000) -> HTTPServer:
    """Create a server sharing this process's service state; port 0 selects a free port."""
    return HTTPServer((host, port), SubscriptionHandler)


def main() -> None:
    """Run the local UI/API server until interrupted."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("port must be between 0 and 65535")
    with create_server(args.host, args.port) as server:
        host, port = server.server_address
        print(f"Local: http://{host}:{port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
