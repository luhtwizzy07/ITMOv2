"""Security checks of the real HTTP parser, headers and failure responses."""

import json
import logging
import socket
import threading
import unittest
from http.server import ThreadingHTTPServer
from unittest.mock import patch

import service
from exercise_client import Exercise


class HttpSecurityTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.shop = service.Shop()
        cls.handler = service.make_handler(cls.shop)
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), cls.handler)
        cls.server.daemon_threads = True
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.client = Exercise()
        cls.client.base = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.thread.join(timeout=5)
        cls.server.server_close()
        cls.shop.close()

    def raw(self, data):
        with socket.create_connection(self.server.server_address, timeout=5) as connection:
            connection.sendall(data)
            result = b""
            while True:
                chunk = connection.recv(65536)
                if not chunk:
                    break
                result += chunk
        return result

    def test_invalid_json_is_a_client_error(self):
        for payload in (b"{", b"[]", b"null", b'{"username":"alice","password":NaN}',
                        b'{"username":"alice","username":"staff","password":"x"}'):
            with self.subTest(payload=payload):
                status, body = self.client.call("POST", "/login", raw=payload)
                self.assertEqual(status, 400)
                self.assertNotIn("type", body)

    def test_non_json_post_rejected(self):
        status, _ = self.client.call("POST", "/login", {"username": "alice", "password": "learn-alice"},
                                     {"Content-Type": "text/plain"})
        self.assertEqual(status, 415)

    def test_invalid_unicode_review_is_rejected_without_poisoning_reads(self):
        # JSON escapes can carry unpaired surrogates even in a valid UTF-8 body.
        with Exercise() as client:
            auth = client.login()
            for text in ("\ud800", "\udfff", "hello\ud800world"):
                with self.subTest(text=ascii(text)):
                    payload = json.dumps({"product": "chair", "text": text}).encode("ascii")
                    status, _ = client.call("POST", "/reviews", headers=auth, raw=payload)
                    self.assertEqual(status, 400)
            self.assertEqual(client.call("GET", "/reviews/view", headers=auth),
                             (200, "<html><body></body></html>"))
            self.assertEqual(client.call("GET", "/assistant/context?order_id=1", headers=auth)[0], 200)

    def test_valid_unicode_review_round_trips(self):
        with Exercise() as client:
            auth = client.login()
            text = "Удобный стул 🪑"
            self.assertEqual(client.call("POST", "/reviews", {"product": "chair", "text": text}, auth)[0], 201)
            status, page = client.call("GET", "/reviews/view", headers=auth)
            self.assertEqual(status, 200)
            self.assertIn(text, page)

    def test_deeply_nested_json_is_a_client_error(self):
        payload = b'{"username":' + b'[' * 1100 + b'0' + b']' * 1100 + b',"password":"x"}'
        self.assertEqual(self.client.call("POST", "/login", raw=payload)[0], 400)

    def test_json_charset_is_supported(self):
        status, _ = self.client.call("POST", "/login", {"username": "alice", "password": "learn-alice"},
                                     {"Content-Type": "application/json; charset=utf-8"})
        self.assertEqual(status, 200)

    def test_large_request_rejected(self):
        status, _ = self.client.call("POST", "/login", raw=b"x" * 65537)
        self.assertEqual(status, 413)

    def test_invalid_content_length_rejected(self):
        for value in (b"garbage", b"-1"):
            with self.subTest(value=value):
                response = self.raw(b"POST /login HTTP/1.0\r\nContent-Type: application/json\r\nContent-Length: " + value + b"\r\n\r\n")
                self.assertIn(b"400", response.split(b"\r\n", 1)[0])

    def test_duplicate_content_length_rejected(self):
        response = self.raw(b"POST /login HTTP/1.0\r\nContent-Type: application/json\r\nContent-Length: 0\r\nContent-Length: 0\r\n\r\n")
        self.assertIn(b"400", response.split(b"\r\n", 1)[0])

    def test_transfer_encoding_rejected(self):
        response = self.raw(b"POST /login HTTP/1.0\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\n\r\n")
        self.assertIn(b"400", response.split(b"\r\n", 1)[0])

    def test_incomplete_body_times_out(self):
        # A short timeout for this test uses the same handler path as the default 3s.
        with patch.object(self.handler, "timeout", 0.1, create=True):
            response = self.raw(b"POST /login HTTP/1.0\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{")
        self.assertIn(b"408", response.split(b"\r\n", 1)[0])

    def test_security_headers_and_no_python_version(self):
        self.client.call("GET", "/health")
        headers = self.client.trace[-1]["response"]["headers"]
        self.assertEqual(headers.get("Cache-Control"), "no-store")
        self.assertEqual(headers.get("X-Content-Type-Options"), "nosniff")
        self.assertIn("default-src 'none'", headers.get("Content-Security-Policy", ""))
        self.assertNotIn("Python", headers.get("Server", ""))

    def test_unhandled_error_does_not_disclose_details(self):
        with patch.object(self.shop, "dispatch", side_effect=RuntimeError("TEST_INTERNAL_SECRET")), patch.object(logging, "exception"):
            status, body = self.client.call("GET", "/health")
        self.assertEqual(status, 500)
        self.assertEqual(body, {"error": "internal error"})

    def test_unsupported_method_is_405(self):
        self.assertEqual(self.client.call("DELETE", "/orders")[0], 405)

    def test_connection_capacity_is_bounded(self):
        self.assertTrue(hasattr(service, "LocalShopServer"), "bounded server missing")
        server = service.LocalShopServer(("127.0.0.1", 0), self.handler)
        self.addCleanup(server.server_close)
        for _ in range(16):
            self.assertTrue(server.workers.acquire(blocking=False))
        self.assertFalse(server.workers.acquire(blocking=False))
        a, b = socket.socketpair()
        self.addCleanup(a.close)
        self.addCleanup(b.close)
        server.process_request(a, ("127.0.0.1", 1))
        self.assertIn(b"503 Service Unavailable", b.recv(4096))


if __name__ == "__main__":
    unittest.main()
