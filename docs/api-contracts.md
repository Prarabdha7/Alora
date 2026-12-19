# API contracts

Base path: `/`. JSON responses use `Content-Type: application/json`. Errors should use `{ "error": { "code": "...", "message": "..." } }` without leaking private data.

## Health

`GET /health` returns `200 { "status": "ok", "service": "alora-api" }`. It reports service availability only and contains no impact claims.

## FoodShare donations

`POST /donations` requires a Cognito User Pool token in the `Authorization` header. It creates a donation and returns `201` with a generated `donationId`, `status: "available"`, and timestamps. The API derives `donorUserId` from the verified token subject; callers cannot provide it. Required fields are `title`, `sourceType`, `category`, positive numeric `quantity`, `unit`, timezone-aware ISO 8601 `preparedAt` and `collectionDeadline`, `storageMethod`, and `location` containing only `locality` and `region`. Supported source types: `restaurant`, `household`, `wedding`, `event`, `caterer`, and `other`. Supported units: `servings`, `kg`, `items`, and `boxes`. Supported storage methods: `ambient`, `chilled`, `frozen`, `insulated`, and `other`. Optional `safetyNotes` is limited to 1000 characters; `allergens` and `dietaryTags` are lists of up to 30 strings each. Collection deadline must be later than preparation time.

The DynamoDB item stores the validated fields plus `locationKey` (normalized region and locality), `statusDeadlineKey`, `status`, `createdAt`, and `updatedAt`. `StatusDeadlineIndex` supports available or lifecycle status ordered by collection deadline. `LocationStatusDeadlineIndex` supports location scoped lookups ordered by status and deadline. Exact collection addresses and donor contact details are intentionally excluded.

`GET /donations/{donationId}` requires a Cognito token and returns `200` only to the donation owner; missing or non-owned records return `404`. `GET /donations` remains public and returns only discovery fields, never `donorUserId`. Invalid input returns `400` with the standard error shape. The API has no assignment flow and must not be used for real donor data until volunteer/NGO authorization is added. It stores no donor contact details or precise addresses. Acceptance, moderation, and delivery tracking remain future work.

`GET /donations` lists records by `status` (default `available`) ordered by collection deadline. Optional `region` and `locality` must be supplied together to scope results to a location. `limit` defaults to 25 and has a maximum of 100. A `nextToken` from a previous response can be supplied to continue pagination. Results use DynamoDB indexes; the endpoint does not scan the table.

## PostOffice attachment contract

FoodShare may later submit an optional message attachment containing `messageText` and `identityMode` (`anonymous`, `person`, or `organization`). A revealed identity should use a stable profile reference and display label, not raw contact information. PostOffice owns message storage, mailbox, and moderation behavior. Confirm this proposed contract with both module owners before implementation.

## Winter Post Office API

The page uses these routes for shared community notes:

- `GET /notes?category={help|kind|letter|wish|thanks}&viewerId={uuid}` returns up to 50 newest notes. Both query parameters are optional.
- `POST /notes` accepts `{ "category": "kind", "message": "...", "author": "..." }`.
- `POST /notes/{id}/likes` accepts `{ "viewerId": "..." }` and is idempotent per browser ID.
- `POST /notes/{id}/replies` accepts `{ "author": "...", "message": "..." }`.

Notes are public and unauthenticated in this initial API. The browser ID prevents accidental repeat likes but does not provide verified identity or abuse protection. The Post Office API uses its own API Gateway URL, exposed as `PostOfficeApiUrl`; the donation API uses `DonationsApi`. Local development can serve both through SAM at `http://127.0.0.1:3000`.
