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
    rescue_priority = payload.get("rescuePriority")
    if (payload["sourceType"] == "wedding" and rescue_priority not in {"urgent", "same-day", "next-day"}) or (rescue_priority is not None and payload["sourceType"] != "wedding"):
        raise ValidationError("rescuePriority is only valid for wedding offerings and must be urgent, same-day, or next-day")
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
        **({"rescuePriority": rescue_priority} if rescue_priority else {}),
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


def notification_preferences_table():
    import boto3

    return boto3.resource("dynamodb").Table(os.environ["NGO_NOTIFICATION_PREFERENCES_TABLE"])


def send_email(recipient, subject, text_body):
    sender = os.environ.get("NOTIFICATION_FROM_EMAIL", "").strip()
    if not sender or not recipient:
        return False
    import boto3

    try:
        boto3.client("ses").send_email(
            Source=sender,
            Destination={"ToAddresses": [recipient]},
            Message={"Subject": {"Data": subject}, "Body": {"Text": {"Data": text_body}}},
        )
        return True
    except Exception as error:
        print(f"Email delivery failed ({type(error).__name__}).")
        return False


def send_urgent_ngo_alerts(donation):
    if not os.environ.get("NOTIFICATION_FROM_EMAIL", "").strip():
        return
    from boto3.dynamodb.conditions import Key

    matches = notification_preferences_table().query(
        IndexName="LocationIndex",
        KeyConditionExpression=Key("locationKey").eq(donation["locationKey"]),
        Limit=100,
    ).get("Items", [])
    rescue_url = os.environ.get("FRONTEND_URL", "http://localhost:5173").rstrip("/") + "/winter-wedding-rescue"
    cognito = __import__("boto3").client("cognito-idp")
    for ngo in matches:
        if ngo.get("alertsEnabled") is not True:
            continue
        username = ngo.get("userName")
        if not username:
            continue
        current_groups = cognito.admin_list_groups_for_user(
            UserPoolId=os.environ["COGNITO_USER_POOL_ID"], Username=username,
        ).get("Groups", [])
        if not any(group.get("GroupName") == "VerifiedNGOs" for group in current_groups):
            continue
        send_email(
            ngo.get("email"),
            "Urgent wedding food available nearby",
            f"An urgent wedding food offering is available in {donation['location']['locality']}, {donation['location']['region']}.\n\n"
            f"{donation['title']} — {donation['quantity']} {donation['unit']}\n"
            f"Collect by: {donation['collectionDeadline']}\n\n"
            f"Review details and reserve it: {rescue_url}\n\nOnly a verified NGO account can claim wedding food.",
        )


def notify_rescue_complete(donation):
    recipients = {donation.get("donorEmail"), donation.get("claimantEmail")}
    recipients.discard(None)
    recipients.discard("")
    total = impact_summary()["completedRescues"]
    for recipient in recipients:
        send_email(
            recipient,
            "Both sides confirmed the Alora pickup",
            f"The pickup for {donation.get('title', 'your food offering')} is confirmed complete.\n\n"
            f"Alora has recorded {total} completed food rescues so far. Thank you for helping food reach a new table.",
        )


def save_ngo_notification_preference(event, subject):
    claims = user_claims(event)
    groups = claims.get("cognito:groups", [])
    if isinstance(groups, str):
        groups = [groups]
    if "VerifiedNGOs" not in groups or claims.get("email_verified") not in (True, "true"):
        return response(403, {"error": {"code": "NGO_NOT_VERIFIED", "message": "Only verified NGOs with a confirmed email can subscribe to local alerts."}})
    method = event.get("httpMethod", "").upper()
    if method == "GET":
        from boto3.dynamodb.conditions import Key

        items = notification_preferences_table().query(KeyConditionExpression=Key("userId").eq(subject)).get("Items", [])
        return response(200, {"preferences": items})
    try:
        payload = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return response(400, {"error": {"code": "INVALID_REQUEST", "message": "Enter a valid locality and region."}})
    if not isinstance(payload, dict):
        return response(400, {"error": {"code": "INVALID_REQUEST", "message": "Enter a valid locality and region."}})
    locality, region = payload.get("locality"), payload.get("region")
    enabled = payload.get("alertsEnabled")
    if not isinstance(locality, str) or not locality.strip() or len(locality.strip()) > 100 or not isinstance(region, str) or not region.strip() or len(region.strip()) > 100 or not isinstance(enabled, bool):
        return response(400, {"error": {"code": "INVALID_REQUEST", "message": "Enter a locality, region, and alert preference."}})
    locality, region = locality.strip(), region.strip()
    location_key = f"{region.casefold()}#{locality.casefold()}"
    preference = {
        "userId": subject, "locationKey": location_key, "locality": locality, "region": region,
        "email": claims["email"], "userName": claims.get("cognito:username", claims["email"]),
        "alertsEnabled": enabled, "updatedAt": datetime.now(timezone.utc).isoformat(),
    }
    notification_preferences_table().put_item(Item=preference)
    return response(200, {"preference": preference, "message": "Local wedding food alert preference saved."})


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
    source_type = parameters.get("sourceType")
    if source_type is not None and source_type not in SOURCE_TYPES:
        raise ValidationError("sourceType is not supported")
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
    source_filter = source_type is not None
    now = datetime.now(timezone.utc).isoformat()
    if region:
        location_key = f"{region.strip().casefold()}#{locality.strip().casefold()}"
        if status == "available":
            sort_condition = "#statusDeadline BETWEEN :from_deadline AND :to_deadline"
            sort_values = {":from_deadline": f"{status}#{now}", ":to_deadline": f"{status}#\uffff"}
        else:
            sort_condition = "begins_with(#statusDeadline, :prefix)"
            sort_values = {":prefix": f"{status}#"}
        query_args = dict(
            IndexName="LocationStatusDeadlineIndex",
            KeyConditionExpression=f"#location = :location AND {sort_condition}",
            ExpressionAttributeNames={"#location": "locationKey", "#statusDeadline": "statusDeadlineKey", "#sourceType": "sourceType"},
            ExpressionAttributeValues={":location": location_key, **sort_values, ":sourceType": source_type or ""},
            Limit=limit,
            ScanIndexForward=True,
        )
        if source_filter:
            query_args["FilterExpression"] = "#sourceType = :sourceType"
        else:
            query_args["ExpressionAttributeNames"].pop("#sourceType")
            query_args["ExpressionAttributeValues"].pop(":sourceType")
        if exclusive_start_key:
            query_args["ExclusiveStartKey"] = exclusive_start_key
        result = table().query(**query_args)
    else:
        key_condition = "#status = :status AND #deadline > :now" if status == "available" else "#status = :status"
        query_values = {":status": status, ":now": now, ":sourceType": source_type or ""}
        query_names = {"#status": "status", "#deadline": "collectionDeadline", "#sourceType": "sourceType"}
        if status != "available":
            query_values.pop(":now")
            query_names.pop("#deadline")
        query_args = dict(
            IndexName="StatusDeadlineIndex",
            KeyConditionExpression=key_condition,
            ExpressionAttributeNames=query_names,
            ExpressionAttributeValues=query_values,
            Limit=limit,
            ScanIndexForward=True,
        )
        if source_filter:
            query_args["FilterExpression"] = "#sourceType = :sourceType"
        else:
            query_args["ExpressionAttributeNames"].pop("#sourceType")
            query_args["ExpressionAttributeValues"].pop(":sourceType")
        if exclusive_start_key:
            query_args["ExclusiveStartKey"] = exclusive_start_key
        result = table().query(**query_args)
    public_fields = {
        "donationId", "title", "sourceType", "category", "quantity", "unit", "preparedAt",
        "collectionDeadline", "storageMethod", "safetyNotes", "allergens", "dietaryTags",
        "location", "status", "createdAt", "updatedAt", "rescuePriority",
    }
    items = [{key: value for key, value in item.items() if key in public_fields} for item in result.get("Items", [])]
    return {"items": items, "nextToken": encode_token(result.get("LastEvaluatedKey"))}


def count_status(status, source_type=None):
    count = 0
    start_key = None
    while True:
        args = {
            "IndexName": "StatusDeadlineIndex",
            "KeyConditionExpression": "#status = :status" + (" AND #deadline > :now" if status == "available" else ""),
            "ExpressionAttributeNames": {"#status": "status"},
            "ExpressionAttributeValues": {":status": status},
            "Select": "COUNT",
        }
        if status == "available":
            args["ExpressionAttributeNames"]["#deadline"] = "collectionDeadline"
            args["ExpressionAttributeValues"][":now"] = datetime.now(timezone.utc).isoformat()
        if source_type:
            args["FilterExpression"] = "#sourceType = :sourceType"
            args["ExpressionAttributeNames"]["#sourceType"] = "sourceType"
            args["ExpressionAttributeValues"][":sourceType"] = source_type
        if start_key:
            args["ExclusiveStartKey"] = start_key
        result = table().query(**args)
        count += result.get("Count", 0)
        start_key = result.get("LastEvaluatedKey")
        if not start_key:
            return count


def impact_summary():
    return {
        "availableOfferings": count_status("available"),
        "activeClaims": count_status("claimed"),
        "completedRescues": count_status("delivered"),
        "weddingRescues": count_status("delivered", "wedding"),
        "weddingOfferings": count_status("available", "wedding") + count_status("claimed", "wedding") + count_status("delivered", "wedding"),
        "updatedAt": datetime.now(timezone.utc).isoformat(),
    }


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


def list_my_claims(subject):
    from boto3.dynamodb.conditions import Key

    result = table().query(
        IndexName="ClaimantClaimedAtIndex",
        KeyConditionExpression=Key("claimedByUserId").eq(subject),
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
        if getattr(error, "response", {}).get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return response(200, {"message": "Your interest was already shared with the offering owner."})
        raise


def claim_donation(event, donation_id, subject):
    claims = user_claims(event)
    if claims.get("email_verified") not in (True, "true"):
        return response(403, {"error": {"code": "VERIFIED_EMAIL_REQUIRED", "message": "Confirm your email before claiming food."}})
    try:
        payload = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return response(400, {"error": {"code": "INVALID_REQUEST", "message": "Request body must be valid JSON"}})
    claim_type = payload.get("claimType") if isinstance(payload, dict) else None
    if claim_type not in {"individual", "ngo"}:
        return response(400, {"error": {"code": "INVALID_REQUEST", "message": "Choose individual or NGO claim type."}})
    groups = claims.get("cognito:groups", [])
    if isinstance(groups, str):
        groups = [groups]
    if claim_type == "ngo" and "VerifiedNGOs" not in groups:
        return response(403, {"error": {"code": "NGO_NOT_VERIFIED", "message": "Only verified NGO accounts can claim as an NGO."}})
    now = datetime.now(timezone.utc).isoformat()
    try:
        result = table().update_item(
            Key={"donationId": donation_id},
            UpdateExpression="SET #status = :claimed, statusDeadlineKey = :sort_key, claimedByUserId = :claimant, claimantEmail = :email, claimType = :claim_type, claimedAt = :now, updatedAt = :now REMOVE expiresAt",
            ConditionExpression="#status = :available AND collectionDeadline > :now AND donorUserId <> :claimant",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={":claimed": "claimed", ":available": "available", ":sort_key": f"claimed#{now}", ":claimant": subject, ":email": claims["email"], ":claim_type": claim_type, ":now": now},
            ReturnValues="ALL_NEW",
        )
        return response(200, {"donation": result["Attributes"]})
    except Exception as error:
        if getattr(error, "response", {}).get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            return response(409, {"error": {"code": "NOT_AVAILABLE", "message": "This offering has already been claimed or is no longer available."}})
        raise


def complete_claim(event, donation_id, subject):
    return confirm_pickup(event, donation_id, subject)


def confirm_pickup(event, donation_id, subject):
    now = datetime.now(timezone.utc).isoformat()
    claims = user_claims(event)
    confirmed_field = "giverPickupConfirmedAt" if table().get_item(Key={"donationId": donation_id}).get("Item", {}).get("donorUserId") == subject else "claimerPickupConfirmedAt"
    try:
        result = table().update_item(
            Key={"donationId": donation_id},
            UpdateExpression=f"SET {confirmed_field} = if_not_exists({confirmed_field}, :now), updatedAt = :now",
            ConditionExpression="#status = :claimed AND (donorUserId = :subject OR claimedByUserId = :subject) AND attribute_exists(claimedByUserId)",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={":claimed": "claimed", ":subject": subject, ":now": now},
            ReturnValues="ALL_NEW",
        )
        donation = result["Attributes"]
        if donation.get("giverPickupConfirmedAt") and donation.get("claimerPickupConfirmedAt"):
            try:
                completed = table().update_item(
                    Key={"donationId": donation_id},
                    UpdateExpression="SET #status = :delivered, statusDeadlineKey = :sort_key, updatedAt = :now, deliveredAt = :now",
                    ConditionExpression="#status = :claimed AND attribute_exists(giverPickupConfirmedAt) AND attribute_exists(claimerPickupConfirmedAt)",
                    ExpressionAttributeNames={"#status": "status"},
                    ExpressionAttributeValues={":delivered": "delivered", ":claimed": "claimed", ":sort_key": f"delivered#{now}", ":now": now},
                    ReturnValues="ALL_NEW",
                )
                donation = completed["Attributes"]
            except Exception as error:
                if getattr(error, "response", {}).get("Error", {}).get("Code") != "ConditionalCheckFailedException":
                    raise
                donation = table().get_item(Key={"donationId": donation_id}).get("Item", donation)
        if donation.get("status") == "delivered":
            notify_rescue_complete(donation)
        return response(200, {"donation": donation, "message": "Pickup confirmation saved. The rescue is complete once both the giver and claimer confirm."})
    except Exception as error:
        from botocore.exceptions import ClientError
        if isinstance(error, ClientError) and error.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            existing = table().get_item(Key={"donationId": donation_id}).get("Item")
            if existing and existing.get("status") == "delivered" and subject in {existing.get("donorUserId"), existing.get("claimedByUserId")}:
                return response(200, {"donation": existing, "message": "Both sides have confirmed this pickup."})
            return response(409, {"error": {"code": "NOT_CLAIMED", "message": "This offering has not been claimed or you are not involved."}})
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
    if method == "GET" and path == "/donations/claimed":
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        return response(200, list_my_claims(subject))
    if method == "POST" and path == "/donations/{donationId}/interests":
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        return create_interest(event, params.get("donationId"), subject)
    if method == "GET" and path == "/donations/{donationId}/interests":
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        return donation_interests(params.get("donationId"), subject)
    if method == "POST" and path == "/donations/{donationId}/claim":
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        return claim_donation(event, params.get("donationId"), subject)
    if method == "POST" and path == "/donations/{donationId}/complete":
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        return complete_claim(event, params.get("donationId"), subject)
    if method == "POST" and path == "/donations/{donationId}/confirm-pickup":
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        return confirm_pickup(event, params.get("donationId"), subject)
    if method == "POST" and path == "/ngo-applications":
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign in before applying for NGO verification."}})
        claims = user_claims(event)
        if claims.get("email_verified") not in (True, "true"):
            return response(403, {"error": {"code": "VERIFIED_EMAIL_REQUIRED", "message": "Confirm your email before applying."}})
        try:
            application = json.loads(event.get("body") or "{}")
        except json.JSONDecodeError:
            return response(400, {"error": {"code": "INVALID_APPLICATION", "message": "Request body must be valid JSON."}})
        fields = {"organizationName": 120, "registrationId": 100, "region": 100, "contactName": 100}
        if not isinstance(application, dict) or any(not isinstance(application.get(key), str) or not application[key].strip() or len(application[key]) > max_len for key, max_len in fields.items()):
            return response(400, {"error": {"code": "INVALID_APPLICATION", "message": "Provide the organization name, registration ID, region, and contact name."}})
        website = application.get("website", "")
        if not isinstance(website, str) or len(website) > 200:
            return response(400, {"error": {"code": "INVALID_APPLICATION", "message": "Website must be a text address of at most 200 characters."}})
        application_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc).isoformat()
        import boto3
        boto3.resource("dynamodb").Table(os.environ["NGO_APPLICATIONS_TABLE"]).put_item(Item={
            "applicationId": application_id, "userId": subject, "email": claims.get("email", ""),
            "organizationName": application["organizationName"].strip(), "registrationId": application["registrationId"].strip(),
            "region": application["region"].strip(), "contactName": application["contactName"].strip(),
            "website": website.strip(), "status": "pending", "createdAt": now,
        }, ConditionExpression="attribute_not_exists(applicationId)")
        return response(201, {"applicationId": application_id, "status": "pending", "message": "Application submitted for manual review."})
    if path == "/ngo-notifications" and method in {"GET", "PUT"}:
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign in is required."}})
        return save_ngo_notification_preference(event, subject)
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
        donation.update({"donationId": str(uuid.uuid4()), "donorUserId": subject, "status": "available", "statusDeadlineKey": f"available#{donation['collectionDeadline']}", "expiresAt": int(parse_time(donation["collectionDeadline"], "collectionDeadline").timestamp()), "createdAt": now, "updatedAt": now})
        identity = user_claims(event)
        if identity.get("email") and identity.get("email_verified") in (True, "true"):
            donation["donorEmail"] = identity["email"]
        table().put_item(Item=donation)
        if donation.get("sourceType") == "wedding" and donation.get("rescuePriority") == "urgent":
            send_urgent_ngo_alerts(donation)
        return response(201, donation)
    if method == "GET":
        donation_id = (event.get("pathParameters") or {}).get("donationId")
        if not donation_id:
            if path == "/impact":
                return response(200, impact_summary())
            try:
                return response(200, list_donations(event.get("queryStringParameters")))
            except ValidationError as error:
                return response(400, {"error": {"code": "INVALID_REQUEST", "message": str(error)}})
        if not subject:
            return response(401, {"error": {"code": "UNAUTHORIZED", "message": "Sign-in is required"}})
        result = table().get_item(Key={"donationId": donation_id}).get("Item")
        if result is None or subject not in {result.get("donorUserId"), result.get("claimedByUserId")}:
            return response(404, {"error": {"code": "NOT_FOUND", "message": "Donation not found"}})
        if result.get("donorUserId") != subject:
            result = {key: value for key, value in result.items() if key != "donorUserId"}
        return response(200, result)
    return response(405, {"error": {"code": "METHOD_NOT_ALLOWED", "message": "Method not allowed"}})
