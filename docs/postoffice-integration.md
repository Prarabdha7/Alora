# Post Office integration

The Winter Post Office page uses the serverless API foundation so notes, likes, and replies can be shared across visitors. The frontend keeps the existing browser-storage mode when `VITE_API_BASE_URL` is empty or the API cannot be reached.

## Local API

From the repository root, run `sam local start-api --template infrastructure/template.yaml`. SAM starts the API and Lambda locally, but does not create or emulate DynamoDB. The note routes need the PostOffice table to exist in AWS or a separately configured local DynamoDB emulator. Set `VITE_API_BASE_URL` in `frontend/.env.local` only when that table is available; otherwise leave it empty to use the explicitly labeled browser-only sample mode.

The API supports:

- `GET /notes?viewerId=...` to load notes and the current browser's like state.
- `POST /notes` to add a categorized note.
- `POST /notes/{id}/likes` to add one like per browser ID.
- `POST /notes/{id}/replies` to add a reply.

The visitor ID is generated in the browser and stored locally. It is used only to prevent repeat likes from that browser; it is not an authenticated identity. Notes and replies are public community content, so moderation and authenticated identity should be added before opening the API broadly.

The SAM template provisions a pay-per-request DynamoDB table and an API Gateway endpoint. Running `sam deploy` creates AWS resources; review the change set and account costs before deployment. Image files remain individual assets in `frontend/src/assets/` and are not uploaded into the notes table.
