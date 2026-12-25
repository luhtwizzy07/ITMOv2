"""Byte-level checks for the in-memory subscriber export."""
import unittest
from unittest.mock import patch

import service


class ExportTest(unittest.TestCase):
    def setUp(self):
        service.subscribers.clear()
        self.addCleanup(service.subscribers.clear)

    def test_single_unicode_name(self):
        service.subscribe("Анна")
        self.assertEqual(service.export_subscribers(), "Анна\n".encode("utf-8"))

    def test_sorted_unique_trimmed_case_sensitive_and_removed(self):
        for name in ("Анна", " Ann ", "Ann", "ann", "Bob"):
            service.subscribe(name)
        service.unsubscribe("Bob")
        self.assertEqual(service.export_subscribers(), "Ann\nann\nАнна\n".encode())

    def test_special_characters(self):
        for name, expected in [
            ("A\nB", b"A\\nB\n"), ("A\\nB", b"A\\\\nB\n"),
            ("A\rB", b"A\\rB\n"), ("A\r\nB", b"A\\r\\nB\n"),
            ("A\\B", b"A\\\\B\n"), ("A  B", b"A  B\n"),
        ]:
            with self.subTest(name=name):
                service.subscribers.clear()
                service.subscribe(name)
                self.assertEqual(service.export_subscribers(), expected)
                self.assertEqual(service.list_subscribers(), [name])

    def test_snapshot_once_repeatable_and_current(self):
        service.subscribe("Ann")
        with patch("service.list_subscribers", wraps=service.list_subscribers) as listing:
            self.assertEqual(service.export_subscribers(), b"Ann\n")
            listing.assert_called_once_with()
        self.assertEqual(service.export_subscribers(), b"Ann\n")
        self.assertEqual(service.list_subscribers(), ["Ann"])
        service.subscribe("Bob")
        self.assertEqual(service.export_subscribers(), b"Ann\nBob\n")
        service.unsubscribe("Ann")
        self.assertEqual(service.export_subscribers(), b"Bob\n")

    def test_empty(self):
        self.assertEqual(service.export_subscribers(), b"")
        self.assertEqual(service.list_subscribers(), [])
