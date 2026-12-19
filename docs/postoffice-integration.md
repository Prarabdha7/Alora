# Post Office integration

The Winter Post Office page uses the serverless API foundation so notes, likes, and replies can be shared across visitors. Browser sample mode is used when `VITE_API_BASE_URL` is empty. When a configured API is unavailable, writes pause and the page displays an offline notice.

## Local API

From the repository root, run `sam local start-api --template infrastructure/template.yaml`. SAM starts the API and Lambda locally, but does not create or emulate DynamoDB. The note routes need the PostOffice table to exist in AWS or a separately configured local DynamoDB emulator. Set `VITE_API_BASE_URL` in `frontend/.env.local` only when that table is available; otherwise leave it empty to use the explicitly labeled browser-only sample mode.

The API supports:

- `GET /notes?category=...` to load the newest notes; reads are public.
- `POST /notes` to add a categorized note (Cognito sign-in required).
- `POST /notes/{id}/likes` to add one like per signed-in account.
- `POST /notes/{id}/replies` to add a reply (Cognito sign-in required).

Notes and replies are public community content. Writes require Cognito authentication; author names remain display names entered by the user. The frontend stores the ID token in memory only.

The SAM template provisions a pay-per-request DynamoDB table and an API Gateway endpoint. Running `sam deploy` creates AWS resources; review the change set and account costs before deployment. Image files remain individual assets in `frontend/src/assets/` and are not uploaded into the notes table.
