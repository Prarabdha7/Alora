# Alora

Alora brings year-round food sharing and human connection together. FoodShare helps surplus food find people and organizations that can use it. The Winter Post Office provides a shared community board backed by an optional AWS API. The Winter Wedding Food Rescue is a seasonal campaign within the broader platform.

## Start the frontend

```sh
cd frontend
npm install
npm run dev
```

## Backend

With AWS SAM CLI and Docker installed, run `sam local start-api --template infrastructure/template.yaml` from the root to serve `/health` and the Post Office API locally. Set `VITE_API_BASE_URL=http://127.0.0.1:3000` in `frontend/.env.local` to connect the page. Leave it unset to use browser storage.

See [architecture](docs/architecture.md), [API contracts](docs/api-contracts.md), [PostOffice integration](docs/postoffice-integration.md), and [development workflow](docs/development-workflow.md).
