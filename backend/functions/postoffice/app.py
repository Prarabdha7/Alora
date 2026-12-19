import json
import os
import uuid
from datetime import datetime, timezone

import boto3
from boto3.dynamodb.conditions import Attr, Key
from botocore.exceptions import ClientError


TABLE_NAME = os.environ["POSTOFFICE_TABLE"]
TABLE = boto3.resource("dynamodb").Table(TABLE_NAME)
CATEGORIES = {"help", "kind", "letter", "wish", "thanks"}
HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "content-type,authorization",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
}


def response(status_code, payload):
    return {"statusCode": status_code, "headers": HEADERS, "body": json.dumps(payload)}


def parse_body(event):
    try:
        body = json.loads(event.get("body") or "{}")
        return body if isinstance(body, dict) else None
    except (TypeError, json.JSONDecodeError):
        return None


def note_date(item):
    value = item.get("createdAt")
    if not isinstance(value, str):
        return item.get("date", "")
    try:
        created = datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)
    except ValueError:
        return item.get("date", "")
    today = datetime.now(timezone.utc).date()
    days_ago = (today - created.date()).days
    if days_ago <= 0:
        return "Today"
    if days_ago == 1:
        return "Yesterday"
    return f"{days_ago} days ago"


def public_note(item, viewer_id=None):
    note = {key: item[key] for key in ("id", "category", "message", "author", "date", "likes", "replies") if key in item}
    note["date"] = note_date(item)
    note["liked"] = bool(viewer_id and viewer_id in item.get("likedBy", []))
    return note


def handler(event, context):
    method = (event.get("httpMethod") or "").upper()
    resource = event.get("resource") or event.get("path") or ""
    params = event.get("pathParameters") or {}
    query = event.get("queryStringParameters") or {}

    if method == "GET" and resource == "/notes":
        return list_notes(query.get("category"))
    if method == "POST" and resource == "/notes":
        return create_note(event)
    if method == "POST" and resource == "/notes/{id}/likes":
        return like_note(params.get("id"), event)
    if method == "POST" and resource == "/notes/{id}/replies":
        return add_reply(params.get("id"), event)
    return response(404, {"error": {"code": "not_found", "message": "That Post Office route was not found."}})


def user_id(event):
    claims = ((event.get("requestContext") or {}).get("authorizer") or {}).get("claims") or {}
    return claims.get("sub")


def list_notes(category):
    if category and (not isinstance(category, str) or category not in CATEGORIES):
        return response(400, {"error": {"code": "invalid_category", "message": "Choose a valid note category."}})
    args = {
        "IndexName": "BoardCreatedAtIndex",
        "KeyConditionExpression": Key("board").eq("postoffice"),
        "ScanIndexForward": False,
        "Limit": 50,
    }
    if category:
        args["FilterExpression"] = Attr("category").eq(category)
    result = TABLE.query(**args)
    return response(200, {"notes": [public_note(item) for item in result.get("Items", [])]})


def create_note(event):
    if not user_id(event):
        return response(401, {"error": {"code": "unauthorized", "message": "Sign in to post a note."}})
    body = parse_body(event)
    if body is None:
        return response(400, {"error": {"code": "invalid_json", "message": "The note could not be read."}})
    category = body.get("category")
    message = body.get("message", "").strip() if isinstance(body.get("message"), str) else ""
    author = body.get("author", "A neighbour")
    author = author.strip()[:32] if isinstance(author, str) else "A neighbour"
    if not isinstance(category, str) or category not in CATEGORIES:
        return response(400, {"error": {"code": "invalid_category", "message": "Choose a valid note category."}})
    if not message or len(message) > 280:
        return response(400, {"error": {"code": "invalid_message", "message": "Messages must be between 1 and 280 characters."}})

    now = datetime.now(timezone.utc)
    item = {
        "id": str(uuid.uuid4()),
        "board": "postoffice",
        "createdAt": now.isoformat(timespec="milliseconds"),
        "category": category,
        "message": message,
        "author": author or "A neighbour",
        "date": "Just now",
        "likes": 0,
        "likedBy": [],
        "replies": [],
    }
    TABLE.put_item(Item=item, ConditionExpression="attribute_not_exists(id)")
    return response(201, {"note": public_note(item)})


def like_note(note_id, event):
    viewer_id = user_id(event)
    if not viewer_id:
        return response(401, {"error": {"code": "unauthorized", "message": "Sign in to like a note."}})
    try:
        result = TABLE.update_item(
            Key={"id": note_id},
            UpdateExpression="SET likedBy = list_append(if_not_exists(likedBy, :empty), :viewer_list), #likes = if_not_exists(#likes, :zero) + :one",
            ConditionExpression="attribute_exists(id) AND (attribute_not_exists(likedBy) OR NOT contains(likedBy, :viewer))",
            ExpressionAttributeNames={"#likes": "likes"},
            ExpressionAttributeValues={":empty": [], ":viewer_list": [viewer_id], ":viewer": viewer_id, ":zero": 0, ":one": 1},
            ReturnValues="ALL_NEW",
        )
        return response(200, {"note": public_note(result["Attributes"], viewer_id)})
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") != "ConditionalCheckFailedException":
            raise
        result = TABLE.get_item(Key={"id": note_id}, ConsistentRead=True).get("Item")
        if not result:
            return response(404, {"error": {"code": "note_not_found", "message": "That note is no longer on the board."}})
        return response(200, {"note": public_note(result, viewer_id)})


def add_reply(note_id, event):
    if not user_id(event):
        return response(401, {"error": {"code": "unauthorized", "message": "Sign in to reply to a note."}})
    body = parse_body(event)
    if body is None:
        return response(400, {"error": {"code": "invalid_json", "message": "The reply could not be read."}})
    message = body.get("message", "").strip() if isinstance(body.get("message"), str) else ""
    author = body.get("author", "A neighbour")
    author = author.strip()[:32] if isinstance(author, str) else "A neighbour"
    if not message or len(message) > 180:
        return response(400, {"error": {"code": "invalid_reply", "message": "Replies must be between 1 and 180 characters."}})
    reply = f"{author or 'A neighbour'}: {message}"
    try:
        result = TABLE.update_item(
            Key={"id": note_id},
            UpdateExpression="SET replies = list_append(if_not_exists(replies, :empty), :reply)",
            ConditionExpression="attribute_exists(id)",
            ExpressionAttributeValues={":empty": [], ":reply": [reply]},
            ReturnValues="ALL_NEW",
        )
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") != "ConditionalCheckFailedException":
            raise
        return response(404, {"error": {"code": "note_not_found", "message": "That note is no longer on the board."}})
    return response(200, {"note": public_note(result["Attributes"])})
