import json
import importlib.util
import os
import sys
import unittest
from decimal import Decimal
from datetime import datetime, timedelta, timezone
from pathlib import Path
import types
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
        self.update_parameters = None

    def put_item(self, Item):
        self.items[Item["donationId"]] = Item

    def get_item(self, Key):
        return {"Item": self.items[Key["donationId"]]} if Key["donationId"] in self.items else {}

    def query(self, **parameters):
        self.query_parameters = parameters
        return self.query_result

    def update_item(self, Key, UpdateExpression, ConditionExpression, ExpressionAttributeNames, ExpressionAttributeValues, ReturnValues):
        self.update_parameters = {"UpdateExpression": UpdateExpression, "ConditionExpression": ConditionExpression}
        item = self.items.get(Key["donationId"])
        values = ExpressionAttributeValues
        now = values[":now"]
        if (not item or item.get("status") != values.get(":available", "claimed")
                or (":available" in values and item.get("collectionDeadline") <= now)
                or (":claimant" in values and item.get("donorUserId") == values[":claimant"])
                or (":subject" in values and item.get("donorUserId") != values[":subject"] and item.get("claimedByUserId") != values[":subject"])
                or (":delivered" in values and (not item.get("giverPickupConfirmedAt") or not item.get("claimerPickupConfirmedAt")))):
            error = RuntimeError("Conditional check failed")
            error.response = {"Error": {"Code": "ConditionalCheckFailedException"}}
            raise error
        if ":claimant" in values:
            item.update({"status": values[":claimed"], "claimedByUserId": values[":claimant"], "claimantEmail": values[":email"], "claimType": values[":claim_type"], "claimedAt": now})
            item.pop("expiresAt", None)
        elif ":delivered" in values:
            item.update({"status": values[":delivered"], "deliveredAt": now})
        elif "giverPickupConfirmedAt" in UpdateExpression or "claimerPickupConfirmedAt" in UpdateExpression:
            field = "giverPickupConfirmedAt" if "giverPickupConfirmedAt" in UpdateExpression else "claimerPickupConfirmedAt"
            item.setdefault(field, now)
            item["updatedAt"] = now
        return {"Attributes": item}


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

    def request(self, method, body=None, donation_id=None, subject="test-user", claims=None, resource=None):
        auth_claims = {"sub": subject, **(claims or {})} if subject else {}
        return {
            "httpMethod": method,
            "resource": resource,
            "body": json.dumps(body) if body is not None else None,
            "pathParameters": {"donationId": donation_id} if donation_id else {},
            "requestContext": {"authorizer": {"claims": auth_claims}} if subject else {},
        }

    def test_create_then_get_donation(self):
        created = app.handler(self.request("POST", self.payload), None)
        self.assertEqual(created["statusCode"], 201)
        item = json.loads(created["body"])
        self.assertEqual(item["title"], "Family meal")
        self.assertEqual(item["status"], "available")
        self.assertEqual(item["donorUserId"], "test-user")
        self.assertEqual(item["expiresAt"], int(datetime.fromisoformat(self.payload["collectionDeadline"]).timestamp()))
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
        self.assertEqual(self.table.query_parameters["ExpressionAttributeValues"][":status"], "available")
        self.assertIn("collectionDeadline", self.table.query_parameters["ExpressionAttributeNames"].values())

    def test_lists_by_location_and_status_index(self):
        result = app.handler({"httpMethod": "GET", "queryStringParameters": {"region": "Maharashtra", "locality": "Pune", "status": "available"}}, None)
        self.assertEqual(result["statusCode"], 200)
        self.assertEqual(self.table.query_parameters["IndexName"], "LocationStatusDeadlineIndex")
        query_values = self.table.query_parameters["ExpressionAttributeValues"]
        self.assertEqual(query_values[":location"], "maharashtra#pune")
        self.assertTrue(query_values[":from_deadline"].startswith("available#"))
        self.assertEqual(query_values[":to_deadline"], "available#\uffff")

    def test_rejects_incomplete_location_filter(self):
        result = app.handler({"httpMethod": "GET", "queryStringParameters": {"region": "Maharashtra"}}, None)
        self.assertEqual(result["statusCode"], 400)

    def test_returns_pagination_token(self):
        self.table.query_result = {"Items": [], "LastEvaluatedKey": {"donationId": "next"}}
        result = app.handler({"httpMethod": "GET", "queryStringParameters": None}, None)
        body = json.loads(result["body"])
        self.assertEqual(app.decode_token(body["nextToken"]), {"donationId": "next"})

    def test_wedding_offerings_require_a_rescue_priority(self):
        self.payload["sourceType"] = "wedding"
        with self.assertRaises(app.ValidationError):
            app.validate_donation(self.payload)
        self.payload["rescuePriority"] = "urgent"
        self.assertEqual(app.validate_donation(self.payload)["rescuePriority"], "urgent")

    def test_ngo_application_is_private_and_stored_as_pending(self):
        stored = []
        fake_boto3 = types.ModuleType("boto3")
        fake_boto3.resource = lambda service: types.SimpleNamespace(Table=lambda name: types.SimpleNamespace(put_item=lambda **args: stored.append(args["Item"])))
        application = {"organizationName": "Community Kitchen", "registrationId": "REG-123", "region": "Maharashtra", "contactName": "Asha", "website": "https://example.org"}
        event = self.request("POST", application, subject="ngo-user", claims={"email": "asha@example.org", "email_verified": "true"}, resource="/ngo-applications")
        with patch.dict(sys.modules, {"boto3": fake_boto3}), patch.dict(os.environ, {"NGO_APPLICATIONS_TABLE": "ngo-applications"}):
            result = app.handler(event, None)
        self.assertEqual(result["statusCode"], 201)
        self.assertEqual(stored[0]["status"], "pending")
        self.assertEqual(stored[0]["userId"], "ngo-user")

    def test_claim_requires_a_confirmed_email(self):
        result = app.handler(self.request("POST", {"claimType": "individual"}, donation_id="donation", claims={"email_verified": "false"}, resource="/donations/{donationId}/claim"), None)
        self.assertEqual(result["statusCode"], 403)

    def test_ngos_must_be_manually_verified_before_claiming_as_an_ngo(self):
        result = app.handler(self.request("POST", {"claimType": "ngo"}, donation_id="donation", claims={"email_verified": "true", "email": "ngo@example.org"}, resource="/donations/{donationId}/claim"), None)
        self.assertEqual(result["statusCode"], 403)
        self.assertEqual(json.loads(result["body"])["error"]["code"], "NGO_NOT_VERIFIED")

    def test_claim_reserves_an_offering_once_and_removes_it_from_available(self):
        future = datetime.now(timezone.utc) + timedelta(hours=2)
        self.payload["preparedAt"] = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        self.payload["collectionDeadline"] = future.isoformat()
        created = app.handler(self.request("POST", self.payload, claims={"email": "giver@example.org", "email_verified": "true"}), None)
        donation_id = json.loads(created["body"])["donationId"]
        claim_request = self.request("POST", {"claimType": "individual"}, donation_id=donation_id,
                                     subject="claimant-user",
                                     claims={"email": "claimant@example.org", "email_verified": "true"},
                                     resource="/donations/{donationId}/claim")
        first = app.handler(claim_request, None)
        self.assertEqual(first["statusCode"], 200)
        self.assertEqual(json.loads(first["body"])["donation"]["status"], "claimed")
        self.assertNotIn("expiresAt", self.table.items[donation_id])
        self.assertIn("#status = :available", self.table.update_parameters["ConditionExpression"])
        second = app.handler(claim_request, None)
        self.assertEqual(second["statusCode"], 409)

    def test_pickup_is_complete_only_after_both_sides_confirm(self):
        future = datetime.now(timezone.utc) + timedelta(hours=2)
        self.payload["preparedAt"] = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
        self.payload["collectionDeadline"] = future.isoformat()
        created = app.handler(self.request("POST", self.payload, claims={"email": "giver@example.org", "email_verified": "true"}), None)
        donation_id = json.loads(created["body"])["donationId"]
        claim = self.request("POST", {"claimType": "individual"}, donation_id=donation_id, subject="claimer", claims={"email": "claimer@example.org", "email_verified": "true"}, resource="/donations/{donationId}/claim")
        self.assertEqual(app.handler(claim, None)["statusCode"], 200)
        giver_confirm = self.request("POST", {}, donation_id=donation_id, subject="test-user", resource="/donations/{donationId}/confirm-pickup")
        first = json.loads(app.handler(giver_confirm, None)["body"])
        self.assertEqual(first["donation"]["status"], "claimed")
        self.assertTrue(first["donation"].get("giverPickupConfirmedAt"))
        claimer_confirm = self.request("POST", {}, donation_id=donation_id, subject="claimer", resource="/donations/{donationId}/confirm-pickup")
        second = json.loads(app.handler(claimer_confirm, None)["body"])
        self.assertEqual(second["donation"]["status"], "delivered")
        self.assertTrue(second["donation"].get("claimerPickupConfirmedAt"))

    def test_local_alert_preferences_require_verified_ngo_group(self):
        result = app.handler(self.request("PUT", {"locality": "Pune", "region": "Maharashtra", "alertsEnabled": True}, subject="ngo-user", claims={"email": "ngo@example.org", "email_verified": "true"}, resource="/ngo-notifications"), None)
        self.assertEqual(result["statusCode"], 403)

    def test_verified_ngo_can_save_local_alert_preference(self):
        stored = []
        fake_preferences = types.SimpleNamespace(put_item=lambda **args: stored.append(args["Item"]))
        event = self.request("PUT", {"locality": "Pune", "region": "Maharashtra", "alertsEnabled": True}, subject="ngo-user", claims={"email": "ngo@example.org", "email_verified": "true", "cognito:groups": ["VerifiedNGOs"]}, resource="/ngo-notifications")
        with patch.object(app, "notification_preferences_table", return_value=fake_preferences):
            result = app.handler(event, None)
        self.assertEqual(result["statusCode"], 200)
        self.assertEqual(stored[0]["locationKey"], "maharashtra#pune")


if __name__ == "__main__":
    unittest.main()
