# API contracts

Base path: `/`. JSON responses use `Content-Type: application/json`. Errors should use `{ "error": { "code": "...", "message": "..." } }` without leaking private data.

## Health

`GET /health` returns `200 { "status": "ok", "service": "alora-api" }`. It reports service availability only and contains no impact claims.

## FoodShare donations

`POST /donations` creates a donation and returns `201` with a generated `donationId`, `status: "available"`, and `createdAt`. Required fields are `title`, `sourceType`, `category`, positive numeric `quantity`, `unit`, timezone-aware ISO 8601 `preparedAt` and `collectionDeadline`, and `location` containing only `locality` and `region`. Supported source types: `restaurant`, `household`, `wedding`, `event`, `caterer`, and `other`. Supported units: `servings`, `kg`, `items`, and `boxes`. Optional `safetyNotes` is limited to 1000 characters. Collection deadline must be later than preparation time.

`GET /donations/{donationId}` returns `200` for an existing donation and `404` when it does not exist. Invalid input returns `400` with the standard error shape. The initial slice has no authentication or assignment flow and must not be used for real donor data. It stores no donor contact details or precise addresses. Discovery, acceptance, moderation, and delivery tracking remain future work.

## PostOffice attachment contract

FoodShare may later submit an optional message attachment containing `messageText` and `identityMode` (`anonymous`, `person`, or `organization`). A revealed identity should use a stable profile reference and display label, not raw contact information. PostOffice owns message storage, mailbox, and moderation behavior. Confirm this proposed contract with both module owners before implementation.
