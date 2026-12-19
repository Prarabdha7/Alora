import json
import importlib.util
import unittest
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

APP_PATH = Path(__file__).resolve().parents[1] / "functions" / "donations" / "app.py"
SPEC = importlib.util.spec_from_file_location("donations_app", APP_PATH)
app = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(app)


class FakeTable:
    def __init__(self):
        self.items = {}
        self.query_result = {"Items": []}
        self.query_parameters = None

    def put_item(self, Item):
        self.items[Item["donationId"]] = Item

    def get_item(self, Key):
        return {"Item": self.items[Key["donationId"]]} if Key["donationId"] in self.items else {}

    def query(self, **parameters):
        self.query_parameters = parameters
        return self.query_result


class DonationHandlerTests(unittest.TestCase):
    def setUp(self):
        self.table = FakeTable()
        self.table_patch = patch.object(app, "table", return_value=self.table)
        self.table_patch.start()
        self.addCleanup(self.table_patch.stop)
        self.payload = {
            "title": "  Family meal  ",
            "sourceType": "household",
            "category": "Prepared meals",
            "quantity": 12,
            "unit": "servings",
            "preparedAt": "2026-12-19T10:00:00+05:30",
            "collectionDeadline": "2026-12-19T13:00:00+05:30",
            "storageMethod": "chilled",
            "location": {"locality": "Pune", "region": "Maharashtra"},
            "safetyNotes": "Keep chilled",
        }

    def request(self, method, body=None, donation_id=None, subject="test-user"):
        return {
            "httpMethod": method,
            "body": json.dumps(body) if body is not None else None,
            "pathParameters": {"donationId": donation_id} if donation_id else {},
            "requestContext": {"authorizer": {"claims": {"sub": subject}}} if subject else {},
        }

    def test_create_then_get_donation(self):
        created = app.handler(self.request("POST", self.payload), None)
        self.assertEqual(created["statusCode"], 201)
        item = json.loads(created["body"])
        self.assertEqual(item["title"], "Family meal")
        self.assertEqual(item["status"], "available")
        self.assertEqual(item["donorUserId"], "test-user")
        fetched = app.handler(self.request("GET", donation_id=item["donationId"]), None)
        self.assertEqual(fetched["statusCode"], 200)
        self.assertEqual(json.loads(fetched["body"]), item)

    def test_rejects_invalid_json(self):
        result = app.handler({"httpMethod": "POST", "body": "{", "requestContext": {"authorizer": {"claims": {"sub": "test-user"}}}}, None)
        self.assertEqual(result["statusCode"], 400)

    def test_rejects_deadline_before_preparation(self):
        self.payload["collectionDeadline"] = "2026-12-19T09:00:00+05:30"
        result = app.handler(self.request("POST", self.payload), None)
        self.assertEqual(result["statusCode"], 400)
        self.assertEqual(len(self.table.items), 0)

    def test_returns_not_found_for_missing_donation(self):
        result = app.handler(self.request("GET", donation_id="missing"), None)
        self.assertEqual(result["statusCode"], 404)

    def test_requires_sign_in_to_create(self):
        result = app.handler(self.request("POST", self.payload, subject=None), None)
        self.assertEqual(result["statusCode"], 401)

    def test_donor_cannot_read_another_users_donation(self):
        created = app.handler(self.request("POST", self.payload), None)
        donation_id = json.loads(created["body"])["donationId"]
        result = app.handler(self.request("GET", donation_id=donation_id, subject="another-user"), None)
        self.assertEqual(result["statusCode"], 404)

    def test_json_response_supports_dynamodb_decimal_values(self):
        result = app.response(200, {"quantity": Decimal("12.5")})
        self.assertEqual(json.loads(result["body"]), {"quantity": 12.5})

    def test_normalizes_location_and_adds_discovery_keys(self):
        donation = app.validate_donation(self.payload)
        self.assertEqual(donation["locationKey"], "maharashtra#pune")
        self.assertEqual(donation["storageMethod"], "chilled")
        self.assertEqual(donation["quantity"], Decimal("12"))

    def test_accepts_fractional_quantity_as_dynamodb_decimal(self):
        self.payload["quantity"] = 1.5
        donation = app.validate_donation(self.payload)
        self.assertEqual(donation["quantity"], Decimal("1.5"))

    def test_lists_by_status_index_by_default(self):
        result = app.handler({"httpMethod": "GET", "queryStringParameters": None}, None)
        self.assertEqual(result["statusCode"], 200)
        self.assertEqual(self.table.query_parameters["IndexName"], "StatusDeadlineIndex")
        self.assertEqual(self.table.query_parameters["ExpressionAttributeValues"], {":status": "available"})

    def test_lists_by_location_and_status_index(self):
        result = app.handler({"httpMethod": "GET", "queryStringParameters": {"region": "Maharashtra", "locality": "Pune", "status": "available"}}, None)
        self.assertEqual(result["statusCode"], 200)
        self.assertEqual(self.table.query_parameters["IndexName"], "LocationStatusDeadlineIndex")
        self.assertEqual(self.table.query_parameters["ExpressionAttributeValues"], {":location": "maharashtra#pune", ":prefix": "available#"})

    def test_rejects_incomplete_location_filter(self):
        result = app.handler({"httpMethod": "GET", "queryStringParameters": {"region": "Maharashtra"}}, None)
        self.assertEqual(result["statusCode"], 400)

    def test_returns_pagination_token(self):
        self.table.query_result = {"Items": [], "LastEvaluatedKey": {"donationId": "next"}}
        result = app.handler({"httpMethod": "GET", "queryStringParameters": None}, None)
        body = json.loads(result["body"])
        self.assertEqual(app.decode_token(body["nextToken"]), {"donationId": "next"})


if __name__ == "__main__":
    unittest.main()
