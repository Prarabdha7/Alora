import json
import os
import re
from datetime import datetime, timezone

import boto3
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
        TABLE.put_item(
            Item={"email": normalized, "consentAt": datetime.now(timezone.utc).isoformat(), "source": "impact-page"},
            ConditionExpression="attribute_not_exists(email)",
        )
        return response(201, {"message": "You’re on Alora’s update list."})
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") != "ConditionalCheckFailedException":
            raise
        return response(200, {"message": "This email is already on Alora’s update list."})
