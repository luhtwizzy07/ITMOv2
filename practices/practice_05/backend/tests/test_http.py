"""Public HTTP-contract checks against a real local server and TCP sockets."""

import http.client
import importlib
import importlib.util
import json
from pathlib import Path
import re
import select
import socket
import subprocess
import sys
import threading
import unittest
from unittest.mock import patch

import service


ROOT = Path(__file__).resolve().parents[1]


class HttpContractTest(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(
            importlib.util.find_spec("web_server"), "feature HTTP adapter is missing",
        )
        self.adapter = importlib.import_module("web_server")
        self.assertTrue(hasattr(self.adapter, "create_server"), "server factory is missing")
        service.subscribers.clear()
        self.addCleanup(service.subscribers.clear)
        self.server = self.adapter.create_server("127.0.0.1", 0)
        self.thread = threading.Thread(
            target=self.server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True,
        )
        self.thread.start()
        self.addCleanup(self.stop_server)

    def stop_server(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)

    def request(self, method="GET", path="/api/subscribers", body=None, headers=None):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=7)
        try:
            connection.request(method, path, body=body, headers=headers or {})
            response = connection.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            connection.close()

    def raw_request(self, headers, body=b"", end_body=False):
        with socket.create_connection(self.server.server_address, timeout=7) as connection:
            connection.sendall(("\r\n".join(headers) + "\r\n\r\n").encode("ascii") + body)
            if end_body:
                connection.shutdown(socket.SHUT_WR)
            response = http.client.HTTPResponse(connection)
            try:
                response.begin()
                return response.status, dict(response.getheaders()), response.read()
            finally:
                response.close()

    def assert_json_response(self, response, status):
        actual_status, headers, body = response
        self.assertEqual(actual_status, status)
        self.assertEqual(headers.get("Cache-Control"), "no-store")
        self.assertIn("application/json", headers.get("Content-Type", ""))
        self.assertIn("utf-8", headers.get("Content-Type", "").lower())
        self.assertEqual(int(headers["Content-Length"]), len(body))
        return json.loads(body.decode("utf-8"))

    def post(self, value, content_type="application/json"):
        return self.request(
            "POST", body=json.dumps(value, ensure_ascii=False).encode("utf-8"),
            headers={"Content-Type": content_type},
        )

    def assert_error(self, response, status, code, message=None):
        data = self.assert_json_response(response, status)
        self.assertEqual(set(data), {"error"})
        self.assertEqual(set(data["error"]), {"code", "message"})
        self.assertEqual(data["error"]["code"], code)
        self.assertTrue(data["error"]["message"])
        if message is not None:
            self.assertEqual(data["error"]["message"], message)
        self.assertEqual(self.assert_json_response(self.request(), 200), {"subscribers": ["Ann"]})

    def test_empty_list_has_utf8_json_and_no_store(self):
        self.assertEqual(self.assert_json_response(self.request(), 200), {"subscribers": []})

    def test_post_normalizes_name_and_returns_current_list(self):
        data = self.assert_json_response(self.post({"name": " Ann "}), 200)
        self.assertEqual(data, {"subscribed": True, "subscribers": ["Ann"]})
        self.assertEqual(self.assert_json_response(self.request(), 200), {"subscribers": ["Ann"]})

    def test_duplicate_is_success_without_second_entry(self):
        self.post({"name": "Ann"})
        self.assertEqual(
            self.assert_json_response(self.post({"name": " Ann "}), 200),
            {"subscribed": True, "subscribers": ["Ann"]},
        )

    def test_names_remain_case_sensitive_sorted_and_unicode(self):
        for name in ("bob", "ann", "Ann", "Анна"):
            self.post({"name": name})
        self.assertEqual(
            self.assert_json_response(self.request(), 200),
            {"subscribers": ["Ann", "ann", "bob", "Анна"]},
        )

    def test_blank_names_preserve_state(self):
        self.post({"name": "Ann"})
        for name in ("", " ", "\t\n"):
            with self.subTest(name=name):
                self.assert_error(
                    self.post({"name": name}), 400, "empty_name", "Имя не должно быть пустым",
                )

    def test_missing_name_and_wrong_types_preserve_state(self):
        self.post({"name": "Ann"})
        for value in ({}, {"name": None}, {"name": 42}, {"name": True}, {"name": []}, {"name": {}}):
            with self.subTest(value=value):
                self.assert_error(self.post(value), 400, "invalid_name", "Имя должно быть строкой")

    def test_non_object_json_preserves_state(self):
        self.post({"name": "Ann"})
        for value in ([], "Bob", None, 42):
            with self.subTest(value=value):
                self.assert_error(self.post(value), 400, "invalid_request", "Ожидается JSON-объект")

    def test_invalid_json_utf8_and_empty_body_preserve_state(self):
        self.post({"name": "Ann"})
        for body in (
            b"", b"{", b'{"name":"Bob"} trailing', b"\xff",
            b'{"name":"Bad","extra":NaN}',
            b'{"name":"Bad","extra":Infinity}',
            b'{"name":"Bad","extra":-Infinity}',
        ):
            with self.subTest(body=body):
                self.assert_error(
                    self.request("POST", body=body, headers={"Content-Type": "application/json"}),
                    400, "invalid_json", "Некорректный JSON",
                )

    def test_wrong_mime_preserves_state(self):
        self.post({"name": "Ann"})
        self.assert_error(
            self.post({"name": "Bob"}, "text/plain"),
            415, "unsupported_media_type", "Используйте application/json",
        )

    def test_json_with_utf8_charset_is_accepted(self):
        self.assertEqual(
            self.assert_json_response(self.post({"name": "Анна"}, "application/json; charset=utf-8"), 200),
            {"subscribed": True, "subscribers": ["Анна"]},
        )

    def test_additional_json_fields_are_ignored(self):
        self.assertEqual(
            self.assert_json_response(self.post({"name": "Ann", "subscribers": ["Bob"], "extra": 42}), 200),
            {"subscribed": True, "subscribers": ["Ann"]},
        )

    def test_query_strings_do_not_change_known_route(self):
        response = self.request(
            "POST", "/api/subscribers?ignored=yes", b'{"name":"Ann"}',
            {"Content-Type": "application/json"},
        )
        self.assertEqual(self.assert_json_response(response, 200)["subscribers"], ["Ann"])
        self.assertEqual(
            self.assert_json_response(self.request(path="/api/subscribers?sort=reverse"), 200),
            {"subscribers": ["Ann"]},
        )

    def test_unknown_paths_and_repository_files_are_not_served(self):
        self.post({"name": "Ann"})
        for path in ("/api/missing", "/service.py", "/../service.py", "/%2e%2e/service.py", "/index.html"):
            with self.subTest(path=path):
                self.assert_error(self.request(path=path), 404, "not_found", "Страница не найдена")

    def test_unsupported_methods_return_405_and_allow(self):
        self.post({"name": "Ann"})
        for method in ("PUT", "PATCH", "DELETE", "OPTIONS", "BREW"):
            with self.subTest(method=method):
                response = self.request(method)
                self.assert_error(response, 405, "method_not_allowed", "Метод не поддерживается")
                self.assertEqual({item.strip() for item in response[1]["Allow"].split(",")}, {"GET", "POST"})
        response = self.request("POST", "/", b"", {"Content-Type": "application/json"})
        self.assertEqual(response[0], 405)
        self.assertEqual(response[1]["Allow"], "GET")

    def test_head_is_rejected_without_a_response_body(self):
        status, headers, body = self.request("HEAD")
        self.assertEqual(status, 405)
        self.assertEqual({item.strip() for item in headers["Allow"].split(",")}, {"GET", "POST"})
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(body, b"")

    def test_static_allowlist_serves_real_ui_resources(self):
        for route, filename, content_type in (
            ("/", "index.html", "text/html"),
            ("/app.js", "app.js", "javascript"),
            ("/styles.css", "styles.css", "text/css"),
            ("/favicon.svg", "favicon.svg", "image/svg+xml"),
        ):
            with self.subTest(route=route):
                status, headers, body = self.request(path=route + "?v=1")
                self.assertEqual(status, 200)
                self.assertIn(content_type, headers["Content-Type"])
                self.assertEqual(body, (ROOT / "static" / filename).read_bytes())

    def test_exact_8192_byte_request_is_accepted(self):
        prefix, suffix = b'{"name":"', b'"}'
        name = "A" * (8192 - len(prefix) - len(suffix))
        body = prefix + name.encode("ascii") + suffix
        self.assertEqual(len(body), 8192)
        response = self.request("POST", body=body, headers={"Content-Type": "application/json"})
        self.assertEqual(self.assert_json_response(response, 200), {"subscribed": True, "subscribers": [name]})

    def test_oversized_body_and_declared_size_preserve_state(self):
        self.post({"name": "Ann"})
        self.assert_error(self.post({"name": "я" * 5000}), 413, "request_too_large", "Запрос слишком большой")
        for declared_length in ("8193", "9" * 5000):
            with self.subTest(declared_digits=len(declared_length)):
                response = self.raw_request([
                    "POST /api/subscribers HTTP/1.1", "Host: localhost",
                    "Content-Type: application/json", "Content-Length: " + declared_length,
                ])
                self.assert_error(response, 413, "request_too_large", "Запрос слишком большой")
                self.assertEqual(response[1].get("Connection"), "close")

    def test_invalid_lengths_and_transfer_encoding_preserve_state(self):
        self.post({"name": "Ann"})
        for extra in (
            [], ["Content-Length: -1"], ["Content-Length: nope"],
            ["Content-Length: 1.5"], ["Content-Length: 2", "Content-Length: 2"],
            ["Transfer-Encoding: chunked"],
        ):
            with self.subTest(headers=extra):
                response = self.raw_request([
                    "POST /api/subscribers HTTP/1.1", "Host: localhost",
                    "Content-Type: application/json", *extra,
                ])
                self.assert_error(response, 400, "invalid_request", "Некорректный запрос")
                self.assertEqual(response[1].get("Connection"), "close")

    def test_incomplete_request_body_closes_connection_without_mutation(self):
        self.post({"name": "Ann"})
        response = self.raw_request([
            "POST /api/subscribers HTTP/1.1", "Host: localhost",
            "Content-Type: application/json", "Content-Length: 30",
        ], body=b"{}", end_body=True)
        self.assert_error(response, 400, "invalid_request", "Некорректный запрос")
        self.assertEqual(response[1].get("Connection"), "close")

    def test_stalled_body_times_out_without_mutation(self):
        self.post({"name": "Ann"})
        response = self.raw_request([
            "POST /api/subscribers HTTP/1.1", "Host: localhost",
            "Content-Type: application/json", "Content-Length: 30",
        ], body=b"{}")
        self.assert_error(response, 400, "invalid_request", "Некорректный запрос")
        self.assertEqual(response[1].get("Connection"), "close")

    def test_unexpected_server_error_is_structured_and_hides_details(self):
        self.post({"name": "Ann"})
        with patch("service.list_subscribers", side_effect=RuntimeError("private traceback detail")):
            response = self.request()
        self.assert_error(response, 500, "internal_error", "Не удалось выполнить запрос")
        self.assertNotIn(b"private traceback detail", response[2])

    def test_new_cli_process_starts_empty_and_reports_actual_port(self):
        self.post({"name": "Ann"})
        process = subprocess.Popen(
            [sys.executable, "web_server.py", "--host", "127.0.0.1", "--port", "0"],
            cwd=ROOT, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        )
        try:
            readable, _, _ = select.select([process.stdout], [], [], 3)
            self.assertTrue(readable, "CLI did not print its Local URL")
            line = process.stdout.readline()
            match = re.search(r"http://127\.0\.0\.1:(\d+)", line)
            self.assertIsNotNone(match, line)
            port = int(match.group(1))
            self.assertGreater(port, 0)
            connection = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
            try:
                connection.request("GET", "/api/subscribers")
                response = connection.getresponse()
                self.assertEqual(response.status, 200)
                self.assertEqual(json.loads(response.read()), {"subscribers": []})
            finally:
                connection.close()
        finally:
            process.terminate()
            process.communicate(timeout=3)

    def test_export_success_bytes_headers_and_repeatability(self):
        for names, expected in [
            (["Анна"], "Анна\n".encode()),
            (["Ann", "ann", "Анна"], "Ann\nann\nАнна\n".encode()),
            (["Ольга", "Анна", "Игорь"], "Анна\nИгорь\nОльга\n".encode()),
        ]:
            with self.subTest(names=names):
                service.subscribers.clear()
                for name in names:
                    self.post({"name": name})
                before = self.assert_json_response(self.request(), 200)
                for _ in range(2):
                    status, headers, body = self.request(path="/api/subscribers/export")
                    self.assertEqual(status, 200)
                    self.assertEqual(body, expected)
                    self.assertEqual(headers["Content-Type"], "text/plain; charset=utf-8")
                    self.assertEqual(headers["Content-Disposition"],
                                     'attachment; filename="subscribers.txt"')
                    self.assertEqual(int(headers["Content-Length"]), len(expected))
                    self.assertEqual(headers["Cache-Control"], "no-store")
                self.assertEqual(self.assert_json_response(self.request(), 200), before)

    def handler_wire(self, method):
        from io import BytesIO
        from unittest.mock import Mock
        connection = Mock()
        connection.makefile.return_value = BytesIO(
            f"{method} /api/subscribers/export HTTP/1.1\r\nHost: localhost\r\n\r\n".encode()
        )
        wire = BytesIO()
        connection.sendall.side_effect = wire.write
        self.adapter.SubscriptionHandler(connection, ("127.0.0.1", 0), Mock())
        return wire.getvalue()

    def test_export_empty_before_and_after_last_unsubscribe(self):
        for _ in range(2):
            status, headers, body = self.request(path="/api/subscribers/export")
            self.assertEqual(status, 204)
            self.assertEqual(body, b"")
            self.assertEqual(headers["Cache-Control"], "no-store")
            for key in ("Content-Type", "Content-Length", "Content-Disposition"):
                self.assertNotIn(key, headers)
            self.assertEqual(self.handler_wire("GET").split(b"\r\n\r\n", 1)[1], b"")
            self.assertEqual(service.list_subscribers(), [])
            self.post({"name": "Анна"})
            self.request("POST", "/api/unsubscribe", b'{"name":"\\u0410\\u043d\\u043d\\u0430"}',
                         {"Content-Type": "application/json"})

    def test_export_errors_methods_and_head(self):
        self.post({"name": "Ann"})
        for method in ("POST", "PUT", "HEAD"):
            with self.subTest(method=method):
                response = self.request(method, "/api/subscribers/export",
                                        b'{"name":"Intruder"}',
                                        {"Content-Type": "application/json"})
                self.assertEqual(response[0], 405)
                self.assertEqual(response[1]["Allow"], "GET")
                self.assertEqual(response[1]["Cache-Control"], "no-store")
                self.assertNotIn("Content-Disposition", response[1])
                if method == "HEAD":
                    self.assertEqual(response[2], b"")
                    wire = self.handler_wire("HEAD")
                    self.assertTrue(wire.startswith(b"HTTP/1.1 405 "))
                    self.assertEqual(wire.split(b"\r\n\r\n", 1)[1], b"")
                else:
                    self.assert_error(response, 405, "method_not_allowed",
                                      "Метод не поддерживается")
        self.assert_error(self.request(path="/api/subscribers/export/missing"),
                          404, "not_found")
        self.assertEqual(service.list_subscribers(), ["Ann"])

    def test_export_failures_and_recovery(self):
        self.post({"name": "Ann"})
        for target, kwargs in [
            ("service.list_subscribers", {"side_effect": RuntimeError("private detail")}),
            ("service.export_subscribers", {"side_effect": RuntimeError("private detail")}),
            ("service.list_subscribers", {"return_value": ["\ud800"]}),
        ]:
            with self.subTest(target=target, kwargs=kwargs):
                with patch(target, **kwargs):
                    response = self.request(path="/api/subscribers/export")
                self.assert_error(response, 500, "internal_error", "Не удалось выполнить запрос")
                self.assertNotIn("Content-Disposition", response[1])
                self.assertNotIn(b"private detail", response[2])
                self.assertEqual(self.request(path="/api/subscribers/export")[2], b"Ann\n")
                self.assertEqual(service.list_subscribers(), ["Ann"])

    def test_export_preserves_existing_subscription_routes(self):
        self.post({"name": "Ann"})
        self.assertEqual(self.request(path="/api/subscribers/export")[2], b"Ann\n")
        self.assertEqual(self.assert_json_response(self.post({"name": "Bob"}), 200),
                         {"subscribed": True, "subscribers": ["Ann", "Bob"]})
        response = self.request("POST", "/api/unsubscribe", b'{"name":"Ann"}',
                                {"Content-Type": "application/json"})
        self.assertEqual(self.assert_json_response(response, 200),
                         {"unsubscribed": True, "subscribers": ["Bob"]})
        self.assertEqual(self.request(path="/api/subscribers/export")[2], b"Bob\n")
        self.assertEqual(self.assert_json_response(self.request(), 200), {"subscribers": ["Bob"]})
