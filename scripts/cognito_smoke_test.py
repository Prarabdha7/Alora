import getpass
import json
import os
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path


REGION = "ap-southeast-2"
CLIENT_ID = "438u3geb6qsf9i8m8hkq3u11q9"
API_URL = "https://9b3ravvx18.execute-api.ap-southeast-2.amazonaws.com/Prod/donations"


def run_aws(operation, payload):
    with tempfile.NamedTemporaryFile(mode="w", suffix=".json", encoding="utf-8", delete=False) as handle:
        path = Path(handle.name)
        os.chmod(path, 0o600)
        json.dump(payload, handle)
    try:
        command = ["aws", "cognito-idp", operation, "--region", REGION, "--cli-input-json", f"file://{path}"]
        result = subprocess.run(command, text=True, capture_output=True)
        if result.returncode:
            detail = result.stderr.strip()
            private_values = []

            def collect_private_values(value):
                if isinstance(value, dict):
                    for key, item in value.items():
                        if key.lower() in {"username", "email", "password", "confirmationcode"} and isinstance(item, str):
                            private_values.append(item)
                        else:
                            collect_private_values(item)
                elif isinstance(value, list):
                    for item in value:
                        collect_private_values(item)

            collect_private_values(payload)
            for private_value in private_values:
                detail = detail.replace(private_value, "[hidden]")
            print("AWS CLI request failed.")
            if "Unable to locate credentials" in detail or "ExpiredToken" in detail:
                print("Your AWS CLI session may have expired. Run `aws login` and try again.")
            else:
                print(detail or "AWS returned an error without details.")
            sys.exit(1)
        # Cognito confirmation operations succeed with an empty response body.
        # Treat that as a successful no-content response instead of parsing it as JSON.
        output = result.stdout.strip()
        return json.loads(output) if output else {}
    finally:
        path.unlink(missing_ok=True)


def request(method, token=None, body=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = token
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API_URL, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            return response.status
    except urllib.error.HTTPError as error:
        return error.code


def main():
    print("Alora Cognito sign-in check")
    print("This checks login without saving a donation or displaying your password or token.")
    email = input("Email for your test account: ").strip()
    if not email:
        print("Enter an email address to continue.")
        return 1
    new_account = input("Is this a new Cognito test account? [y/N]: ").strip().lower() == "y"
    password = getpass.getpass("Cognito password: ")
    if new_account:
        run_aws("sign-up", {
            "ClientId": CLIENT_ID,
            "Username": email,
            "Password": password,
            "UserAttributes": [{"Name": "email", "Value": email}],
        })
        code = input("Enter the verification code Cognito emailed you: ").strip()
        run_aws("confirm-sign-up", {
            "ClientId": CLIENT_ID,
            "Username": email,
            "ConfirmationCode": code,
        })
    result = run_aws("initiate-auth", {
        "ClientId": CLIENT_ID,
        "AuthFlow": "USER_PASSWORD_AUTH",
        "AuthParameters": {"USERNAME": email, "PASSWORD": password},
    })
    token = result["AuthenticationResult"]["IdToken"]
    public_status = request("GET")
    anonymous_status = request("POST", body={})
    authenticated_status = request("POST", token=token, body={})
    print(f"Public donation list: HTTP {public_status} (expected 200)")
    print(f"Anonymous donation write: HTTP {anonymous_status} (expected 401)")
    print(f"Signed-in request validation: HTTP {authenticated_status} (expected 400; no donation is saved)")
    if (public_status, anonymous_status, authenticated_status) == (200, 401, 400):
        print("Cognito and API authorization are working.")
        return 0
    print("One or more responses differed from the expected status codes.")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
