# API contracts

Base path: `/`. JSON responses use `Content-Type: application/json`. Errors should use `{ "error": { "code": "...", "message": "..." } }` without leaking private data.

## Health

`GET /health` returns `200 { "status": "ok", "service": "alora-api" }`. It reports service availability only and contains no impact claims.

## Future FoodShare integration

Donation endpoints are not implemented yet. Proposed records should include an opaque donation ID, source type, food category, quantity and unit, prepared-at time, collection deadline, storage/safety notes, and location reference. Validate required fields, timestamps, supported units, and caller permissions on the server. Never expose donor contact details through discovery responses.

## PostOffice attachment contract

FoodShare may later submit an optional message attachment containing `messageText` and `identityMode` (`anonymous`, `person`, or `organization`). A revealed identity should use a stable profile reference and display label, not raw contact information. PostOffice owns message storage, mailbox, and moderation behavior. Confirm this proposed contract with both module owners before implementation.

## Winter Post Office API

The page uses these routes for shared community notes:

- `GET /notes?category={help|kind|letter|wish|thanks}&viewerId={uuid}` returns up to 50 newest notes. Both query parameters are optional.
- `POST /notes` accepts `{ "category": "kind", "message": "...", "author": "..." }`.
- `POST /notes/{id}/likes` accepts `{ "viewerId": "..." }` and is idempotent per browser ID.
- `POST /notes/{id}/replies` accepts `{ "author": "...", "message": "..." }`.

Notes are public and unauthenticated in this initial API. The browser ID prevents accidental repeat likes but does not provide verified identity or abuse protection.
