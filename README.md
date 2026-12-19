# Alora

Alora brings year-round food sharing and human connection together. FoodShare helps surplus food find people and organizations that can use it. PostOffice, developed independently by a teammate, brings community messages and letters. The Winter Wedding Food Rescue is a seasonal campaign within the broader platform.

## Start the frontend

```sh
cd frontend
npm install
npm run dev
```

## Backend

Run the standard library test suite from the root with `python -m unittest discover -s backend/tests`. With AWS SAM CLI and Docker installed, run `sam local start-api --template infrastructure/template.yaml` to serve `/health` locally.

See [architecture](docs/architecture.md), [API contracts](docs/api-contracts.md), [PostOffice integration](docs/postoffice-integration.md), and [development workflow](docs/development-workflow.md).

## Check Cognito API sign-in

With the AWS CLI logged in, run `python3 scripts/cognito_smoke_test.py`. The script prompts for a test email and password without echoing the password. Choose `y` for a new user to receive and enter Cognito's email verification code, or `n` for an already verified user. It checks public listing and authenticated/unauthenticated writes without saving a donation. Do not share the password, verification code, or token.
