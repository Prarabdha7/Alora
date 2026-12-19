import base64
import json
import math
import os
import uuid
from datetime import datetime, timezone
from decimal import Decimal


SOURCE_TYPES = {"restaurant", "household", "wedding", "event", "caterer", "other"}
UNITS = {"servings", "kg", "items", "boxes"}
STORAGE_METHODS = {"ambient", "chilled", "frozen", "insulated", "other"}
STATUSES = {"available", "claimed", "collected", "delivered", "cancelled"}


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
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "content-type,authorization",
            "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        },
        "body": json.dumps(body, default=lambda value: float(value) if isinstance(value, Decimal) else str(value)),
    }


def table():
    import boto3

    return boto3.resource("dynamodb").Table(os.environ["DONATIONS_TABLE"])


def interests_table():
    import boto3

    return boto3.resource("dynamodb").Table(os.environ["DONATION_INTERESTS_TABLE"])


def encode_token(key):
    if not key:
        return None
    raw = json.dumps(key, default=lambda value: float(value) if isinstance(value, Decimal) else str(value)).encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_token(token):
    if token is None:
        return None
    if not isinstance(token, str) or len(token) > 4096:
        raise ValidationError("nextToken is invalid")
    try:
        raw = base64.urlsafe_b64decode(token + "=" * (-len(token) % 4))
        key = json.loads(raw)
    except (ValueError, json.JSONDecodeError) as error:
        raise ValidationError("nextToken is invalid") from error
    if not isinstance(key, dict) or not key or any(not isinstance(value, (str, int, float)) for value in key.values()):
        raise ValidationError("nextToken is invalid")
    return key


def list_donations(parameters):
    parameters = parameters or {}
    status = parameters.get("status", "available")
    if status not in STATUSES:
        raise ValidationError("status is not supported")
    region = parameters.get("region")
    locality = parameters.get("locality")
    if bool(region) != bool(locality):
        raise ValidationError("region and locality must be provided together")
    if region and (len(region) > 100 or len(locality) > 100):
        raise ValidationError("region and locality must be at most 100 characters")
    limit_value = parameters.get("limit", "25")
    try:
        limit = int(limit_value)
    except (ValueError, TypeError) as error:
        raise ValidationError("limit must be an integer between 1 and 100") from error
    if not 1 <= limit <= 100:
        raise ValidationError("limit must be an integer between 1 and 100")
    exclusive_start_key = decode_token(parameters.get("nextToken"))
    if region:
        location_key = f"{region.strip().casefold()}#{locality.strip().casefold()}"
        result = table().query(
            IndexName="LocationStatusDeadlineIndex",
            KeyConditionExpression="#location = :location AND begins_with(#statusDeadline, :prefix)",
            ExpressionAttributeNames={"#location": "locationKey", "#statusDeadline": "statusDeadlineKey"},
            ExpressionAttributeValues={":location": location_key, ":prefix": f"{status}#"},
            Limit=limit,
            ScanIndexForward=True,
            **({"ExclusiveStartKey": exclusive_start_key} if exclusive_start_key else {}),
        )
    else:
        result = table().query(
            IndexName="StatusDeadlineIndex",
            KeyConditionExpression="#status = :status",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={":status": status},
            Limit=limit,
            ScanIndexForward=True,
            **({"ExclusiveStartKey": exclusive_start_key} if exclusive_start_key else {}),
        )
    public_fields = {
        "donationId", "title", "sourceType", "category", "quantity", "unit", "preparedAt",
        "collectionDeadline", "storageMethod", "safetyNotes", "allergens", "dietaryTags",
        "location", "status", "createdAt", "updatedAt",
    }
    items = [{key: value for key, value in item.items() if key in public_fields} for item in result.get("Items", [])]
    return {"items": items, "nextToken": encode_token(result.get("LastEvaluatedKey"))}


def user_id(event):
    context = event.get("requestContext") or {}
    authorizer = context.get("authorizer") or {}
    claims = authorizer.get("claims") or {}
    return claims.get("sub")


def user_claims(event):
    return (((event.get("requestContext") or {}).get("authorizer") or {}).get("claims") or {})


def list_my_donations(subject):
    from boto3.dynamodb.conditions import Key

    result = table().query(
        IndexName="DonorCreatedAtIndex",
        KeyConditionExpression=Key("donorUserId").eq(subject),
        ScanIndexForward=False,
        Limit=100,
    )
    return {"items": result.get("Items", [])}


def donation_interests(donation_id, subject):
    donation = table().get_item(Key={"donationId": donation_id}).get("Item")
    if not donation or donation.get("donorUserId") != subject:
        return response(404, {"error": {"code": "NOT_FOUND", "message": "Offering not found"}})
    from boto3.dynamodb.conditions import Key

    result = interests_table().query(
        KeyConditionExpression=Key("donationId").eq(donation_id),
        ProjectionExpression="requesterEmail, requestedAt",
        Limit=100,
    )
    return response(200, {"interests": result.get("Items", [])})


def create_interest(event, donation_id, subject):
    try:
        payload = json.loads(event.get("body") or "")
    except json.JSONDecodeError:
        return response(400, {"error": {"code": "INVALID_REQUEST", "message": "Request body must be valid JSON"}})
    claims = user_claims(event)
    email = claims.get("email")
    if payload != {"shareEmail": True} or not email or claims.get("email_verified") not in (True, "true"):
        return response(400, {"error": {"code": "CONSENT_REQUIRED", "message": "A confirmed account and explicit email sharing consent are required."}})
    donation = table().get_item(Key={"donationId": donation_id}).get("Item")
    if not donation or donation.get("status") != "available":
        return response(404, {"error": {"code": "NOT_AVAILABLE", "message": "This offering is no longer available."}})
    if donation.get("donorUserId") == subject:
        return response(400, {"error": {"code": "OWN_OFFERING", "message": "You cannot request your own offering."}})
    now = datetime.now(timezone.utc).isoformat()
    try:
        interests_table().put_item(
            Item={"donationId": donation_id, "requesterUserId": subject, "requesterEmail": email, "requestedAt": now},
            ConditionExpression="attribute_not_exists(donationId) AND attribute_not_exists(requesterUserId)",
        )
        return response(201, {"message": "Your interest was shared with the offering owner."})
    except Exception as error:
        from botocore.exceptions import ClientError
        if isinstance(error, ClientError) and error.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return response(200, {"message": "Your interest was already shared with the offering owner."})
        raise


def handler(event, context):
    method = event.get("httpMethod")
    path = event.get("resource") or ""
    params = event.get("pathParameters") or {}
    subject = user_id(event)
    if method == "GET" and path == "/donations/mine":
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        return response(200, list_my_donations(subject))
    if method == "POST" and path == "/donations/{donationId}/interests":
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        return create_interest(event, params.get("donationId"), subject)
    if method == "GET" and path == "/donations/{donationId}/interests":
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        return donation_interests(params.get("donationId"), subject)
    if method == "POST":
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        try:
            payload = json.loads(event.get("body") or "")
            donation = validate_donation(payload)
        except (json.JSONDecodeError, ValidationError) as error:
            message = "Request body must be valid JSON" if isinstance(error, json.JSONDecodeError) else str(error)
            return response(400, {"error": {"code": "INVALID_REQUEST", "message": message}})
        now = datetime.now(timezone.utc).isoformat()
        donation.update({"donationId": str(uuid.uuid4()), "donorUserId": subject, "status": "available", "statusDeadlineKey": f"available#{donation['collectionDeadline']}", "createdAt": now, "updatedAt": now})
        table().put_item(Item=donation)
        return response(201, donation)
    if method == "GET":
        donation_id = (event.get("pathParameters") or {}).get("donationId")
        if not donation_id:
            try:
                return response(200, list_donations(event.get("queryStringParameters")))
            except ValidationError as error:
                return response(400, {"error": {"code": "INVALID_REQUEST", "message": str(error)}})
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        result = table().get_item(Key={"donationId": donation_id}).get("Item")
        if result is None or result.get("donorUserId") != subject:
            return response(404, {"error": {"code": "NOT_FOUND", "message": "Donation not found"}})
        return response(200, result)
    return response(405, {"error": {"code": "METHOD_NOT_ALLOWED", "message": "Method not allowed"}})
