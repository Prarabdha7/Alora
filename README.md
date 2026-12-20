# Alora

Alora brings year-round food sharing and human connection together. FoodShare helps surplus food find people and organizations that can use it. The Winter Post Office provides a shared community board backed by AWS. The Winter Wedding Food Rescue and The Noel Post are seasonal experiences within the broader platform. The Noel Post is available at `/noel-post`.

## Start the frontend

```sh
cd frontend
npm install
npm run dev
```

## Backend

With AWS SAM CLI and Docker installed, run `sam local start-api --template infrastructure/template.yaml` from the root to serve the health, FoodShare, Post Office, and subscription routes. SAM does not create or emulate DynamoDB tables; data routes need the corresponding table provisioned. Copy `frontend/.env.example` to `frontend/.env.local` for configuration. After deployment, use the `PostOfficeApiUrl`, `DonationsApi`, and `SubscriptionsApi` stack outputs. FoodShare discovery and note reads are public. Posting offerings or Post Office content requires a confirmed Cognito account. Expressing interest shares the requester’s verified email with the offering owner only after explicit consent. Impact signup stores an opt-in; automatic email delivery is not configured. The frontend keeps its Cognito ID token in memory only. Leave API URLs unset for local sample content; that content stays in the browser and is not shared.

See [architecture](docs/architecture.md), [API contracts](docs/api-contracts.md), [PostOffice integration](docs/postoffice-integration.md), and [development workflow](docs/development-workflow.md).

## Check Cognito API sign-in

With the AWS CLI logged in, run `python3 scripts/cognito_smoke_test.py`. The script prompts for a test email and password without echoing the password. Choose `y` for a new user to receive and enter Cognito's email verification code, or `n` for an already verified user. It checks public listing and authenticated/unauthenticated writes without saving a donation. Do not share the password, verification code, or token.
