"""Send a weekly digest to people who explicitly opted in to Alora updates."""
import os
from datetime import datetime, timezone

import boto3
from boto3.dynamodb.conditions import Attr, Key


def scan_all(table):
    items = []
    response = table.scan()
    items.extend(response.get("Items", []))
    while response.get("LastEvaluatedKey"):
        response = table.scan(ExclusiveStartKey=response["LastEvaluatedKey"])
        items.extend(response.get("Items", []))
    return items


def count_status(table, status, source_type=None, deadline_after=None):
    key_condition = Key("status").eq(status)
    if deadline_after:
        key_condition = key_condition & Key("collectionDeadline").gt(deadline_after)
    total = 0
    args = {"IndexName": "StatusDeadlineIndex", "KeyConditionExpression": key_condition, "Select": "COUNT"}
    if source_type:
        args["FilterExpression"] = Attr("sourceType").eq(source_type)
    while True:
        result = table.query(**args)
        total += result.get("Count", 0)
        if not result.get("LastEvaluatedKey"):
            return total
        args["ExclusiveStartKey"] = result["LastEvaluatedKey"]


def handler(event, context):
    sender = os.environ.get("NOTIFICATION_FROM_EMAIL", "").strip()
    if not sender:
        print("Weekly impact email skipped: NOTIFICATION_FROM_EMAIL is not configured.")
        return {"status": "skipped", "reason": "sender_not_configured"}

    dynamodb = boto3.resource("dynamodb")
    donations = dynamodb.Table(os.environ["DONATIONS_TABLE"])
    subscriptions = scan_all(dynamodb.Table(os.environ["SUBSCRIPTIONS_TABLE"]))
    now = datetime.now(timezone.utc).isoformat()
    available = count_status(donations, "available", deadline_after=now)
    completed = count_status(donations, "delivered")
    wedding = count_status(donations, "delivered", source_type="wedding")
    ses = boto3.client("ses")
    sent = 0
    failed = 0
    for subscription in subscriptions:
        if subscription.get("active", True) is False:
            continue
        email = subscription.get("email")
        token = subscription.get("unsubscribeToken")
        if not email or not token:
            continue
        unsubscribe_url = f"{os.environ['UNSUBSCRIBE_URL']}?token={token}"
        body = (
            "A little Alora community update\n\n"
            f"{available} food offerings are available now.\n"
            f"{completed} pickups have been confirmed by both sides.\n"
            f"{wedding} winter wedding food rescues have been completed.\n\n"
            "These totals come from real Alora records.\n\n"
            f"Unsubscribe from these weekly updates: {unsubscribe_url}\n"
        )
        try:
            ses.send_email(
                Source=sender,
                Destination={"ToAddresses": [email]},
                Message={"Subject": {"Data": "This week in Alora"}, "Body": {"Text": {"Data": body}}},
            )
            sent += 1
        except Exception as error:
            failed += 1
            print(f"Weekly impact email failed ({type(error).__name__}).")
    print(f"Weekly impact digest finished. Sent: {sent}; failed: {failed}.")
    return {"status": "complete", "sent": sent, "failed": failed}
