import importlib.util
import json
import os
import sys
import types
import unittest
from pathlib import Path


class FakeTable:
    def __init__(self):
        self.items = {}

    def put_item(self, Item, ConditionExpression=None):
        self.items[Item["id"]] = Item

    def get_item(self, Key):
        item = self.items.get(Key["id"])
        return {"Item": item} if item else {}

    def update_item(self, Key, UpdateExpression, ConditionExpression, ExpressionAttributeValues, ReturnValues):
        item = self.items.get(Key["id"])
        if not item:
            error = RuntimeError("not found")
            error.response = {"Error": {"Code": "ConditionalCheckFailedException"}}
            raise error
        item["replies"].extend(ExpressionAttributeValues[":reply"])
        return {"Attributes": item}

    def query(self, **kwargs):
        return {"Items": list(self.items.values())}


class PostOfficeHandlerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.table = FakeTable()
        fake_boto3 = types.ModuleType("boto3")
        fake_boto3.resource = lambda service: types.SimpleNamespace(Table=lambda name: cls.table)
        conditions = types.ModuleType("boto3.dynamodb.conditions")
        conditions.Key = lambda name: types.SimpleNamespace(eq=lambda value: (name, value))
        conditions.Attr = lambda name: types.SimpleNamespace(eq=lambda value: (name, value))
        dynamodb = types.ModuleType("boto3.dynamodb")
        dynamodb.conditions = conditions
        sys.modules["boto3"] = fake_boto3
        sys.modules["boto3.dynamodb"] = dynamodb
        sys.modules["boto3.dynamodb.conditions"] = conditions
        fake_botocore = types.ModuleType("botocore")
        fake_exceptions = types.ModuleType("botocore.exceptions")
        fake_exceptions.ClientError = type("ClientError", (Exception,), {})
        fake_botocore.exceptions = fake_exceptions
        sys.modules["botocore"] = fake_botocore
        sys.modules["botocore.exceptions"] = fake_exceptions
        os.environ["POSTOFFICE_TABLE"] = "test-table"
        path = Path(__file__).resolve().parents[1] / "functions" / "postoffice" / "app.py"
        spec = importlib.util.spec_from_file_location("postoffice_app", path)
        cls.app = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.app)

    def event(self, method, resource, body=None, subject=None, board=None):
        claims = {"sub": subject, "email_verified": "true"} if subject else {}
        return {
            "httpMethod": method,
            "resource": resource,
            "body": json.dumps(body) if body is not None else None,
            "pathParameters": {"id": "note-1"},
            "queryStringParameters": {"board": board} if board else {},
            "requestContext": {"authorizer": {"claims": claims}} if subject else {},
        }

    def setUp(self):
        self.table.items.clear()

    def test_anonymous_kindness_note_is_saved_to_shared_postoffice(self):
        result = self.app.handler(self.event("POST", "/notes/anonymous", {"category": "kind", "message": "You are seen."}), None)
        self.assertEqual(result["statusCode"], 201)
        note = json.loads(result["body"])["note"]
        stored = self.table.items[note["id"]]
        self.assertEqual(stored["board"], "postoffice")
        self.assertNotIn("authorUserId", stored)
        self.assertFalse(note["authorVerified"])

    def test_anonymous_route_rejects_help_requests(self):
        result = self.app.handler(self.event("POST", "/notes/anonymous", {"category": "help", "message": "I need a coat."}), None)
        self.assertEqual(result["statusCode"], 400)

    def test_community_board_requires_signed_in_help_posts(self):
        result = self.app.handler(self.event("POST", "/notes", {"board": "community", "category": "help", "message": "Can anyone help?", "author": "Neighbour"}, subject="user-1"), None)
        self.assertEqual(result["statusCode"], 201)
        note = json.loads(result["body"])["note"]
        self.assertTrue(note["authorVerified"])
        self.assertEqual(self.table.items[note["id"]]["board"], "community")

    def test_community_board_rejects_general_wish_category(self):
        result = self.app.handler(self.event("POST", "/notes", {"board": "community", "category": "wish", "message": "Stay warm."}, subject="user-1"), None)
        self.assertEqual(result["statusCode"], 400)

    def test_anyone_can_reply_to_a_public_kindness_note_anonymously(self):
        self.table.items["note-1"] = {"id": "note-1", "board": "postoffice", "category": "kind", "message": "You are seen.", "author": "A neighbour", "date": "Today", "likes": 0, "likedBy": [], "replies": []}
        result = self.app.handler(self.event("POST", "/notes/{id}/public-replies", {"author": "Sam", "message": "Thank you."}), None)
        self.assertEqual(result["statusCode"], 200)
        self.assertEqual(self.table.items["note-1"]["replies"], ["A neighbour: Thank you."])

    def test_anonymous_reply_is_rejected_for_help_request(self):
        self.table.items["note-1"] = {"id": "note-1", "board": "community", "category": "help", "message": "Can anyone help?", "author": "Neighbour", "date": "Today", "likes": 0, "likedBy": [], "replies": []}
        result = self.app.handler(self.event("POST", "/notes/{id}/public-replies", {"message": "I can help."}), None)
        self.assertEqual(result["statusCode"], 401)


if __name__ == "__main__":
    unittest.main()
