import json
import os
import re
import uuid
from datetime import datetime, timezone

import boto3
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import ClientError


TABLE = boto3.resource("dynamodb").Table(os.environ["SUBSCRIPTIONS_TABLE"])
EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "content-type,authorization",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
}


def response(status, payload):
    return {"statusCode": status, "headers": HEADERS, "body": json.dumps(payload)}


def handler(event, context):
    method = (event.get("httpMethod") or "").upper()
    if method == "POST" and (event.get("resource") or "") == "/subscriptions/unsubscribe":
        try:
            body = json.loads(event.get("body") or "{}")
        except (TypeError, json.JSONDecodeError):
            body = {}
        token = body.get("token", "") if isinstance(body, dict) else ""
        if not token or len(token) > 100:
            return response(400, {"error": {"message": "This unsubscribe link is invalid."}})
        matches = []
        scan_args = {"FilterExpression": Attr("unsubscribeToken").eq(token), "Limit": 100}
        while True:
            result = TABLE.scan(**scan_args)
            matches.extend(result.get("Items", []))
            if matches or not result.get("LastEvaluatedKey"):
                break
            scan_args["ExclusiveStartKey"] = result["LastEvaluatedKey"]
        if not matches:
            return response(404, {"error": {"message": "This unsubscribe link is no longer valid."}})
        TABLE.update_item(Key={"email": matches[0]["email"]}, UpdateExpression="SET active = :false, unsubscribedAt = :now", ExpressionAttributeValues={":false": False, ":now": datetime.now(timezone.utc).isoformat()})
        return response(200, {"message": "You have been unsubscribed from Alora impact updates."})
    if method != "POST" or (event.get("resource") or "") != "/subscriptions":
        return response(405, {"error": {"message": "Method not allowed."}})
    try:
        body = json.loads(event.get("body") or "")
    except (TypeError, json.JSONDecodeError):
        return response(400, {"error": {"message": "Enter a valid email address and confirm the opt-in."}})
    if not isinstance(body, dict):
        return response(400, {"error": {"message": "Enter a valid email address and confirm the opt-in."}})
    email = body.get("email")
    if not isinstance(email, str) or len(email) > 254 or not EMAIL.fullmatch(email.strip()):
        return response(400, {"error": {"message": "Enter a valid email address."}})
    if body.get("consent") is not True:
        return response(400, {"error": {"message": "Please confirm that you want to join the update list."}})
    normalized = email.strip().casefold()
    try:
        now = datetime.now(timezone.utc).isoformat()
        TABLE.update_item(
            Key={"email": normalized},
            UpdateExpression="SET consentAt = if_not_exists(consentAt, :now), source = :source, active = :true, unsubscribeToken = :token",
            ExpressionAttributeValues={":now": now, ":source": "impact-page", ":true": True, ":token": str(uuid.uuid4())},
        )
        return response(201, {"message": "You’re on Alora’s weekly impact update list."})
    except ClientError:
        raise
