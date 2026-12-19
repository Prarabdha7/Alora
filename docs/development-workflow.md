# Development workflow

Use `npm install` then `npm run dev` in `frontend/` for the UI. Use `npm run build` there to validate production output. To connect the Post Office page locally, install AWS SAM CLI and Docker, run `sam local start-api --template infrastructure/template.yaml` from the repository root, and set `VITE_API_BASE_URL=http://127.0.0.1:3000` in `frontend/.env.local`. Without that setting, the Post Office page uses browser storage. The health endpoint remains available at `/health`.

The Post Office API and DynamoDB table are defined in `infrastructure/template.yaml`. `sam deploy` provisions AWS resources; inspect the change set and account cost before confirming. The frontend images are separate assets in `frontend/src/assets/` and are not uploaded with community notes.

Keep changes scoped to the module owner, use Conventional Commit messages, and never commit credentials or `.env` files. Do not claim impact until supported by verified records. See [architecture.md](architecture.md) and [api-contracts.md](api-contracts.md) for system boundaries and contracts.
