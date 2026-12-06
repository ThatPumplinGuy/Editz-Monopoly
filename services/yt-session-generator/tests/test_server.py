import json
import unittest

from potoken_generator.extractor import TokenInfo
from potoken_generator.server import PotokenServer


class FakeExtractor:
    def get(self):
        return TokenInfo(
            updated=1_700_000_000,
            potoken="test-token",
            visitor_data="test-visitor",
        )


class SessionServerTests(unittest.TestCase):
    def test_cobalt_route_returns_expected_session_fields(self):
        server = PotokenServer(FakeExtractor())

        status, headers, body = server.get_route_handler("/get_pot")()

        self.assertEqual(status, "200 OK")
        self.assertIn(("Content-Type", "application/json"), headers)
        self.assertEqual(
            json.loads(body),
            {
                "updated": 1_700_000_000,
                "potoken": "test-token",
                "visitor_data": "test-visitor",
            },
        )


if __name__ == "__main__":
    unittest.main()
