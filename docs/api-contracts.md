# API contracts

Base path: `/`. JSON responses use `Content-Type: application/json`. Errors should use `{ "error": { "code": "...", "message": "..." } }` without leaking private data.

## Health

`GET /health` returns `200 { "status": "ok", "service": "alora-api" }`. It reports service availability only and contains no impact claims.

## FoodShare donations

`POST /donations` requires a Cognito User Pool token in the `Authorization` header. It creates a donation and returns `201` with a generated `donationId`, `status: "available"`, and timestamps. The API derives `donorUserId` from the verified token subject; callers cannot provide it. Required fields are `title`, `sourceType`, `category`, positive numeric `quantity`, `unit`, timezone-aware ISO 8601 `preparedAt` and `collectionDeadline`, `storageMethod`, and `location` containing only `locality` and `region`. Supported source types: `restaurant`, `household`, `wedding`, `event`, `caterer`, and `other`. Supported units: `servings`, `kg`, `items`, and `boxes`. Supported storage methods: `ambient`, `chilled`, `frozen`, `insulated`, and `other`. Optional `safetyNotes` is limited to 1000 characters; `allergens` and `dietaryTags` are lists of up to 30 strings each. Collection deadline must be later than preparation time.

The DynamoDB item stores the validated fields plus `locationKey` (normalized region and locality), `statusDeadlineKey`, `status`, `createdAt`, `updatedAt`, and the verified donor email for contact after a claim. Wedding offerings additionally require `rescuePriority` (`urgent`, `same-day`, or `next-day`). `StatusDeadlineIndex` supports lifecycle status ordered by collection deadline. `LocationStatusDeadlineIndex` supports location scoped lookups ordered by status and deadline. `DonorCreatedAtIndex` lets signed-in donors list their own offerings; `ClaimantClaimedAtIndex` lets signed-in claimers list their reservations. Public discovery excludes emails and user IDs.

`GET /donations/{donationId}` requires a Cognito token and returns `200` to the donor or the current claimant; other users receive `404`. Public `GET /donations` returns discovery fields only, excludes expired offerings, and never returns contact details or user IDs. New unclaimed offerings are assigned DynamoDB TTL at `collectionDeadline`; TTL removal is asynchronous, while the API stops listing and claiming an offer as soon as its deadline passes. Claiming an offer removes its TTL so claimed and completed rescue history is retained. No waste processor integration is configured. The list route supports an optional `sourceType=wedding` filter. Invalid input returns `400` with the standard error shape.

`GET /donations` lists records by `status` (default `available`) ordered by collection deadline. Optional `region` and `locality` must be supplied together to scope results to a location. `limit` defaults to 25 and has a maximum of 100. A `nextToken` from a previous response can be supplied to continue pagination. Results use DynamoDB indexes; the endpoint does not scan the table.

## PostOffice attachment contract

FoodShare may later submit an optional message attachment containing `messageText` and `identityMode` (`anonymous`, `person`, or `organization`). A revealed identity should use a stable profile reference and display label, not raw contact information. PostOffice owns message storage, mailbox, and moderation behavior. Confirm this proposed contract with both module owners before implementation.

## Winter Post Office API

The Winter Post Office and Community Board use separate `board` partitions in the shared table:

- `GET /notes?board={postoffice|community}&category=...` returns up to 50 newest notes. The category is optional.
- `POST /notes/anonymous` accepts kindness, open-letter, wish, and gratitude notes on the Post Office only. It does not require an account; submitted display names are optional and are not account verified.
- `POST /notes` requires Cognito sign-in for help requests, offers, and all Community Board posts. Community Board categories are limited to `help` and `offer`.
- `POST /notes/{id}/likes` accepts an empty JSON object and uses the authenticated Cognito subject to make likes idempotent per account.
- `POST /notes/{id}/public-replies` accepts replies to public Post Office kindness, letter, wish, and gratitude notes without sign-in. Anonymous replies display as “A neighbour”.
- `POST /notes/{id}/replies` requires sign-in for requests, offers, and Community Board replies.

Post reads are public. Private routes use Cognito authorization at API Gateway as well as Lambda-side validation. The frontend does not persist notes, food, or accounts in browser storage. If an API URL is missing or the API is unavailable, it reports that state and does not pretend a write succeeded.

FoodShare routes include authenticated `GET /donations/mine`, `GET /donations/claimed`, and `POST /donations/{donationId}/claim` with `{ "claimType": "individual|ngo" }`. Claiming is an atomic conditional update: the first eligible claim changes status to `claimed` and removes it from public available results; later claim attempts receive `409`. Claimers must have confirmed email. `claimType=ngo` additionally requires membership in Cognito group `VerifiedNGOs`; applications at `POST /ngo-applications` are private, stored as pending in `NGOApplicationsTable`, and require manual review before an operator adds the account to that group. The donor and claimant see each other’s verified email only after the offering is claimed.

`POST /donations/{donationId}/confirm-pickup` (and the compatibility route `/complete`) accepts confirmation from either the donor or current claimant. The Lambda derives which side is confirming from the Cognito subject. It marks the rescue `delivered` only after both distinct accounts have confirmed; each side can confirm only its own field. The final confirmation sends a transactional impact email to both parties if SES is configured.

`GET /ngo-notifications` lists the signed-in verified NGO’s alert locations. `PUT /ngo-notifications` accepts `{ "locality": "...", "region": "...", "alertsEnabled": true }`. The handler requires a confirmed account in `VerifiedNGOs` and stores an encrypted preference in `NGONotificationPreferencesTable`. An urgent wedding offering queues matching locality/region recipients for email; group membership is rechecked before sending.

`GET /impact` returns live database counts for currently available offerings, active claims, completed pickups, and wedding-rescue counts. Counts represent offering records, not meal portions or people served. The public `POST /subscriptions` accepts `{ "email": "...", "consent": true }` and stores an opt-in plus a private unsubscribe token. A weekly Lambda digest emails opt-in addresses with live totals and a confirmation-based unsubscribe link. The digest and urgent/transactional mail use SES; an SES sender address and production access are required for delivery to unverified recipients. `POST /subscriptions/unsubscribe` deactivates an opt-in from the confirmation page. Cognito Google federation is provisioned conditionally when Google OAuth credentials are supplied as stack parameters; the Google redirect URI is available in stack outputs.
