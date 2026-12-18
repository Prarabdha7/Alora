# Development workflow

Use `npm install` then `npm run dev` in `frontend/` for the UI. Use `npm run build` there to validate production output. The Python standard library test runs with `python -m unittest discover -s backend/tests` from the repository root. To run the API locally, install AWS SAM CLI and Docker, then run `sam local start-api --template infrastructure/template.yaml` from the repository root and request `/health` on port 3000.

Keep changes scoped to the module owner, use Conventional Commit messages, and never commit credentials or `.env` files. Do not claim impact until supported by verified records. See [architecture.md](architecture.md) and [api-contracts.md](api-contracts.md) for system boundaries and contracts.
