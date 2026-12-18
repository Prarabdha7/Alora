# Contributing

## Development

- Frontend: `cd frontend && npm install && npm run dev`
- Frontend build: `cd frontend && npm run build`
- Backend tests: `python -m unittest discover -s backend/tests`
- Local API: install AWS SAM CLI and Docker, then run `sam local start-api --template infrastructure/template.yaml` from the repository root.

## Boundaries and quality

FoodShare, AWS infrastructure, backend integration, and verified impact are maintained by the core owner. PostOffice and Message Board features belong to their teammate; coordinate through the documented API contract before integration. Preserve privacy, validate inputs, handle failures, keep UI accessible and responsive, and do not invent impact data. Do not commit credentials or local environment files. Use Conventional Commits and avoid source comments.
