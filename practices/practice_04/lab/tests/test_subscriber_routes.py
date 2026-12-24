"""Exercise the HTTP handler and real in-memory service without opening a port."""

from http.client import HTTPResponse
from io import BytesIO
import json
from unittest import TestCase
from unittest.mock import Mock, patch

import service
from web_server import SubscriptionHandler


class SubscriberRoutesTest(TestCase):
    def setUp(self):
        service.subscribers.clear()
        self.addCleanup(service.subscribers.clear)

    def send(self, name=None, path="/api/subscribers", status=200):
        method = "GET" if name is None else "POST"
        body = b"" if name is None else json.dumps({"name": name}).encode()
        headers = (
            f"{method} {path} HTTP/1.1\r\nHost: localhost\r\n"
            f"Content-Type: application/json\r\nContent-Length: {len(body)}\r\n\r\n"
        )
        connection = Mock()
        connection.makefile.return_value = BytesIO(headers.encode() + body)
        wire = BytesIO()
        connection.sendall.side_effect = wire.write
        SubscriptionHandler(connection, ("127.0.0.1", 0), Mock())
        wire.seek(0)
        connection.makefile.return_value = wire
        with HTTPResponse(connection) as response:
            response.begin()
            self.assertEqual(response.status, status)
            return json.loads(response.read())

    def test_subscribe_and_unsubscribe(self):
        self.assertEqual(self.send(), {"subscribers": []})
        self.send("Bob")
        for name in (" Ann ", "Ann"):
            self.assertEqual(self.send(name), {"subscribed": True, "subscribers": ["Ann", "Bob"]})
        for removed in (True, False):
            self.assertEqual(self.send(" Ann ", "/api/unsubscribe"),
                             {"unsubscribed": removed, "subscribers": ["Bob"]})
        self.assertEqual(self.send(), {"subscribers": ["Bob"]})

    def test_invalid_input_preserves_state(self):
        self.send("Анна")
        for path in ("/api/subscribers", "/api/unsubscribe"):
            for name, code in [("   ", "empty_name"), (12, "invalid_name")]:
                with self.subTest(path=path, name=name):
                    self.assertEqual(self.send(name, path, 400)["error"]["code"], code)
        self.assertEqual(self.send(), {"subscribers": ["Анна"]})

    def test_unsubscribe_requires_post(self):
        self.assertEqual(self.send(path="/api/unsubscribe", status=405)["error"]["code"],
                         "method_not_allowed")

    def test_service_error(self):
        with patch("service.unsubscribe", side_effect=RuntimeError):
            self.assertEqual(self.send("Ann", "/api/unsubscribe", 500)["error"]["code"],
                             "internal_error")
