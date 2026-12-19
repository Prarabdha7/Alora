import json
import math
import os
import uuid
from datetime import datetime, timezone
from decimal import Decimal


SOURCE_TYPES = {"restaurant", "household", "wedding", "event", "caterer", "other"}
UNITS = {"servings", "kg", "items", "boxes"}
STORAGE_METHODS = {"ambient", "chilled", "frozen", "insulated", "other"}


class ValidationError(ValueError):
    pass


def parse_time(value, field):
    if not isinstance(value, str):
        raise ValidationError(f"{field} must be an ISO 8601 timestamp")
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as error:
        raise ValidationError(f"{field} must be an ISO 8601 timestamp") from error
    if parsed.tzinfo is None:
        raise ValidationError(f"{field} must include a timezone")
    return parsed.astimezone(timezone.utc)


def validate_donation(payload):
    if not isinstance(payload, dict):
        raise ValidationError("Request body must be a JSON object")
    required = {"title", "sourceType", "category", "quantity", "unit", "preparedAt", "collectionDeadline", "storageMethod", "location"}
    missing = sorted(required - payload.keys())
    if missing:
        raise ValidationError(f"Missing required fields: {', '.join(missing)}")
    for field, limit in (("title", 120), ("category", 80)):
        value = payload[field]
        if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
            raise ValidationError(f"{field} must be a non-empty string of at most {limit} characters")
    if not isinstance(payload["sourceType"], str) or payload["sourceType"] not in SOURCE_TYPES:
        raise ValidationError("sourceType is not supported")
    if not isinstance(payload["unit"], str) or payload["unit"] not in UNITS:
        raise ValidationError("unit is not supported")
    if not isinstance(payload["storageMethod"], str) or payload["storageMethod"] not in STORAGE_METHODS:
        raise ValidationError("storageMethod is not supported")
    quantity = payload["quantity"]
    if isinstance(quantity, bool) or not isinstance(quantity, (int, float)) or not math.isfinite(quantity) or quantity <= 0:
        raise ValidationError("quantity must be a positive number")
    prepared_at = parse_time(payload["preparedAt"], "preparedAt")
    deadline = parse_time(payload["collectionDeadline"], "collectionDeadline")
    if deadline <= prepared_at:
        raise ValidationError("collectionDeadline must be later than preparedAt")
    location = payload["location"]
    if not isinstance(location, dict) or set(location) != {"locality", "region"}:
        raise ValidationError("location must contain locality and region only")
    for field in ("locality", "region"):
        value = location[field]
        if not isinstance(value, str) or not value.strip() or len(value.strip()) > 100:
            raise ValidationError(f"location.{field} must be a non-empty string of at most 100 characters")
    safety_notes = payload.get("safetyNotes", "")
    if not isinstance(safety_notes, str) or len(safety_notes) > 1000:
        raise ValidationError("safetyNotes must be a string of at most 1000 characters")
    allergens = payload.get("allergens", [])
    if not isinstance(allergens, list) or len(allergens) > 30 or any(not isinstance(item, str) or not item.strip() or len(item) > 80 for item in allergens):
        raise ValidationError("allergens must be a list of at most 30 non-empty strings")
    dietary_tags = payload.get("dietaryTags", [])
    if not isinstance(dietary_tags, list) or len(dietary_tags) > 30 or any(not isinstance(item, str) or not item.strip() or len(item) > 80 for item in dietary_tags):
        raise ValidationError("dietaryTags must be a list of at most 30 non-empty strings")
    normalized_location = {"locality": location["locality"].strip(), "region": location["region"].strip()}
    location_key = f"{normalized_location['region'].casefold()}#{normalized_location['locality'].casefold()}"
    return {
        "title": payload["title"].strip(),
        "sourceType": payload["sourceType"],
        "category": payload["category"].strip(),
        "quantity": Decimal(str(quantity)),
        "unit": payload["unit"],
        "preparedAt": prepared_at.isoformat(),
        "collectionDeadline": deadline.isoformat(),
        "storageMethod": payload["storageMethod"],
        "safetyNotes": safety_notes.strip(),
        "allergens": [item.strip() for item in allergens],
        "dietaryTags": [item.strip() for item in dietary_tags],
        "location": normalized_location,
        "locationKey": location_key,
    }


def response(status_code, body):
    return {
        "statusCode": status_code,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, default=lambda value: float(value) if isinstance(value, Decimal) else str(value)),
    }


def table():
    import boto3

    return boto3.resource("dynamodb").Table(os.environ["DONATIONS_TABLE"])


def handler(event, context):
    method = event.get("httpMethod")
    if method == "POST":
        try:
            payload = json.loads(event.get("body") or "")
            donation = validate_donation(payload)
        except (json.JSONDecodeError, ValidationError) as error:
            message = "Request body must be valid JSON" if isinstance(error, json.JSONDecodeError) else str(error)
            return response(400, {"error": {"code": "INVALID_REQUEST", "message": message}})
        now = datetime.now(timezone.utc).isoformat()
        donation.update({"donationId": str(uuid.uuid4()), "status": "available", "statusDeadlineKey": f"available#{donation['collectionDeadline']}", "createdAt": now, "updatedAt": now})
        table().put_item(Item=donation)
        return response(201, donation)
    if method == "GET":
        donation_id = (event.get("pathParameters") or {}).get("donationId")
        if not donation_id:
            return response(400, {"error": {"code": "INVALID_REQUEST", "message": "donationId is required"}})
        result = table().get_item(Key={"donationId": donation_id}).get("Item")
        if result is None:
            return response(404, {"error": {"code": "NOT_FOUND", "message": "Donation not found"}})
        return response(200, result)
    return response(405, {"error": {"code": "METHOD_NOT_ALLOWED", "message": "Method not allowed"}})
