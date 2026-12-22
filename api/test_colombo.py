import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException

from . import colombo as c


def sample():
    a = {"lat": 6.93, "lon": 79.85}
    b = {"lat": 6.931, "lon": 79.85}
    d = {"lat": 6.931, "lon": 79.851}
    return {"elements": [
        {"type": "way", "id": 1, "geometry": [a, b], "tags": {"highway": "primary"}},
        {"type": "way", "id": 2, "geometry": [a, b, d, a], "tags": {"building": "yes"}}
    ]}


class MapTests(unittest.TestCase):
    def test_reject_partial(self):
        for item in ({}, {"elements": []}, {**sample(), "remark": "timed out"}):
            with self.assertRaises(ValueError):
                c.validate(json.dumps(item).encode())

    def test_cached_download(self):
        raw = json.dumps(sample()).encode()
        with tempfile.TemporaryDirectory() as folder, patch.object(
            c, "cache", Path(folder) / "map.json"
        ), patch.object(c, "last_request", None), patch.object(
            c, "urlopen", return_value=io.BytesIO(raw)
        ) as fetch:
            self.assertEqual(c.download(), sample())
            self.assertEqual(c.stored(), sample())
            with self.assertRaises(HTTPException) as ex:
                c.download()
            self.assertEqual(ex.exception.status_code, 429)
            fetch.assert_called_once()
            c.last_request = None
            fetch.side_effect = [io.BytesIO(b'{"remark":"timeout"}'), TimeoutError()]
            with self.assertRaises(HTTPException):
                c.download()
            self.assertEqual(c.stored(), sample())

    def test_failover(self):
        raw = json.dumps(sample()).encode()
        with tempfile.TemporaryDirectory() as folder, patch.object(
            c, "cache", Path(folder) / "map.json"
        ), patch.object(c, "last_request", None), patch.object(
            c, "urlopen", side_effect=[TimeoutError(), io.BytesIO(raw)]
        ) as fetch:
            self.assertEqual(c.download(), sample())
            self.assertEqual(c.stored(), sample())
            self.assertEqual(fetch.call_count, 2)
            self.assertEqual(fetch.call_args.args[0].host, c.servers[1])

    def test_failure_message(self):
        with patch.object(c, "last_request", None), patch.object(
            c, "urlopen", side_effect=[TimeoutError(), c.socket.gaierror()]
        ):
            with self.assertRaises(HTTPException) as result:
                c.download()
            self.assertIn("timed out", result.exception.detail)
            self.assertIn("DNS lookup failed", result.exception.detail)
