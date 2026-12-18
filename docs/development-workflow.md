# Development workflow

Use `npm install` then `npm run dev` in `frontend/` for the UI. Use `npm run build` there to validate production output. The Python standard library test runs with `python -m unittest discover -s backend/tests` from the repository root. To run the API locally, install AWS SAM CLI and Docker, then run `sam local start-api --template infrastructure/template.yaml` from the repository root and request `/health` on port 3000.

The initial health API is deployed as the `alora-foundation` SAM stack in `ap-southeast-2`. Deployment defaults live in `infrastructure/samconfig.toml`; review every proposed change set before confirming deployment. Keep the AWS account on its Free plan and check the current credit balance and plan status before adding resources. Do not upgrade the account plan as part of routine development.

Keep changes scoped to the module owner, use Conventional Commit messages, and never commit credentials or `.env` files. Do not claim impact until supported by verified records. See [architecture.md](architecture.md) and [api-contracts.md](api-contracts.md) for system boundaries and contracts.
