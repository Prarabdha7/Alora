import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "functions" / "health"))
from app import handler


class HealthHandlerTests(unittest.TestCase):
    def test_returns_success_status_and_service(self):
        response = handler({}, None)
        self.assertEqual(response["statusCode"], 200)
        self.assertEqual(json.loads(response["body"]), {"status": "ok", "service": "alora-api"})


if __name__ == "__main__":
    unittest.main()
