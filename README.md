<div align="center">

# ALORA

### Community, together.

**A shared table for surplus food, practical help, and small acts of care.**

<p>
  <a href="https://alora.amplify.app">Live application</a>
  &nbsp;·&nbsp; <a href="#the-platform">The platform</a>
  &nbsp;·&nbsp; <a href="#architecture">Architecture</a>
  &nbsp;·&nbsp; <a href="#local-development">Local development</a>
</p>

<p>
  <img alt="React and Vite" src="https://img.shields.io/badge/React-Vite-315747?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-frontend-557b8d?style=flat-square" />
  <img alt="Python and AWS SAM" src="https://img.shields.io/badge/Python-AWS%20SAM-98765a?style=flat-square" />
</p>

<img src="frontend/public/impact-sharing-table.webp" alt="A neighbour sharing a warm food parcel" width="760" />

</div>

---

Alora connects neighbours, food partners, and community organisations around food that can still be shared. People can offer surplus food, find nearby offerings, coordinate collection, and see activity reflected in live impact totals. The platform also includes a neighbourhood help exchange and a seasonal Post Office for public notes.

## The platform

| Experience | What it does |
| --- | --- |
| **FoodShare** | Lists available food, lets account holders offer food or express interest, and reserves an offer for one claimer. |
| **Pickup coordination** | Donor and claimer each confirm collection before a rescue is marked complete. |
| **Winter wedding rescue** | Helps hosts share time-sensitive wedding food with manually verified NGOs. |
| **Community Board** | Brings help requests and offers together. Posting, replies, and reactions use an Alora account. |
| **Winter Post Office** | Shares public kindness notes and replies, with account-based help requests. |
| **Live impact** | Counts real offering, claim, and completed-pickup records from AWS. |
| **Email updates** | Supports an opt-in weekly impact digest, pickup notices, and locality-based alerts for verified NGOs. |

Food discovery does not reveal donor or claimer contact details. Email addresses are shared between the two parties only after a successful claim.

## Architecture

```mermaid
flowchart LR
    Neighbours[Neighbours and NGOs] --> Web[React and Vite]
    Web --> Auth[Amazon Cognito]
    Web --> API[Amazon API Gateway]
    API --> Lambda[Python Lambda]
    Lambda --> Data[(Amazon DynamoDB)]
    Lambda --> SES[Amazon SES]
    Web --> Hosting[AWS Amplify]
```

The frontend is built with React, TypeScript, Vite, and Tailwind CSS. AWS SAM defines the API, Lambda functions, Cognito user pool, DynamoDB tables, and scheduled digest. Email and password sign-up, email confirmation, and sign-in are handled by Cognito.

### Email delivery

Amazon SES is the delivery service for Alora’s optional weekly impact digest, pickup confirmations, and urgent local NGO alerts. Email signup is stored only after consent. SES sandbox mode can deliver only to verified recipient addresses; delivery to regular recipients becomes available after the sender identity is verified and AWS grants production access.

## Local development

```bash
cd frontend
npm ci
cp .env.example .env.local
npm run dev
```

Add the project’s API and Cognito configuration to `frontend/.env.local`. The variable names are listed in [`frontend/.env.example`](frontend/.env.example). The file stays local and is not part of the repository.

Create a production frontend bundle with:

```bash
npm run build
```

## Project layout

```text
frontend/       React application and static media
backend/        Python Lambda handlers and unit tests
infrastructure/ AWS SAM template and deployment configuration
docs/           API contracts, architecture, and development notes
```

## Further reading

- [Architecture and security boundaries](docs/architecture.md)
- [API contracts](docs/api-contracts.md)
- [Development workflow](docs/development-workflow.md)
- [Post Office integration](docs/postoffice-integration.md)
