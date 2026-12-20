<div align="center">

# ALORA

### A little warmth travels a long way.

**A community platform for sharing surplus food, helping neighbours, and seeing local impact grow.**

<p>
  <a href="https://alora.amplify.app">Open the live app</a>
  &nbsp;·&nbsp; <a href="#how-it-fits-together">Architecture</a>
  &nbsp;·&nbsp; <a href="#run-the-frontend-locally">Run locally</a>
  &nbsp;·&nbsp; <a href="#more-documentation">Documentation</a>
</p>

<p>
  <img alt="React and Vite" src="https://img.shields.io/badge/Frontend-React%20%2B%20Vite-315747?style=flat-square" />
  <img alt="TypeScript" src="https://img.shields.io/badge/Language-TypeScript-557b8d?style=flat-square" />
  <img alt="Python and AWS SAM" src="https://img.shields.io/badge/Backend-Python%20%2B%20AWS%20SAM-98765a?style=flat-square" />
</p>

<img src="frontend/public/impact-sharing-table.webp" alt="A neighbour sharing a warm food parcel" width="760" />

</div>

---

## Why Alora

Good food can be left over after a meal, a celebration, or a busy day. Alora gives people and local organisations one place to offer it, find it, and coordinate a safe pickup. The project also makes room for small acts of neighbourly care through its Post Office and Community Board.

Alora is being built as a hackathon product proposal and working demonstration. Its impact numbers come from real records in the shared database; the app does not turn estimates into claims about meals or people reached.

<details>
<summary><strong>Project at a glance</strong></summary>
<br />

| | |
| --- | --- |
| **Live app** | [alora.amplify.app](https://alora.amplify.app) |
| **Frontend** | React, TypeScript, Vite, and Tailwind CSS |
| **Backend** | API Gateway, Python Lambda, DynamoDB, and Cognito |
| **Hosting and infrastructure** | AWS Amplify and AWS SAM |
| **AWS region** | `ap-southeast-2` |
| **Authentication** | Cognito email and password |

</details>

## What you can do

| Area | What it supports |
| --- | --- |
| **FoodShare** | Browse local food offers, post surplus food, express interest, and reserve an offer. Posting, claiming, and sharing contact interest require an Alora account. |
| **Pickup coordination** | Donors and claimers confirm collection; a rescue is marked complete after both confirm. |
| **Winter wedding rescue** | Share time-sensitive wedding food with verified local NGOs. |
| **Post Office** | Leave public kindness notes and replies. Help requests need an account, and reactions are tied to a signed-in account. |
| **Community Board** | Browse the shared help exchange; sign in or create an account to post, reply, or leave a reaction. |
| **Impact** | See counts calculated from live donation records. |
| **Email updates and notices** | Join an opt-in weekly impact digest, receive pickup confirmations, and let verified NGOs opt in to local urgent-food alerts. Delivery depends on Amazon SES approval. |

## How it fits together

```mermaid
flowchart LR
    Person[Neighbours and NGOs] --> Web[React + Vite app]
    Web --> Auth[Amazon Cognito<br/>email and password]
    Web --> API[Amazon API Gateway]
    API --> Functions[AWS Lambda<br/>Python]
    Functions --> Records[(Amazon DynamoDB)]
    Functions --> Mail[Amazon SES<br/>opt-in email]
    Web --> Hosting[AWS Amplify Hosting]
```

The frontend is hosted by AWS Amplify. AWS SAM defines the API, Lambda functions, Cognito user pool, DynamoDB tables, and weekly impact digest. Food and account actions use Cognito email/password authentication. Google sign-in is not part of the current setup.

Small interactions and seasonal motion are included in the app, with reduced-motion preferences respected.

## Run the frontend locally

Requirements: Node.js 20 or later and npm.

```bash
cd frontend
npm ci
cp .env.example .env.local
npm run dev
```

Open the local URL printed by Vite. The frontend can start without AWS API URLs, but shared features will report that they are not connected. It does not save pretend food offers or impact records to the browser.

To create the production bundle:

```bash
npm run build
```

## Connect the AWS backend

Requirements: AWS CLI configured for the project account, AWS SAM CLI, and Docker for local SAM API emulation.

Deploy the SAM stack from the repository root:

```bash
sam build --template-file infrastructure/template.yaml
sam deploy --guided --template-file infrastructure/template.yaml
```

The stack is named `alora-foundation` and uses `ap-southeast-2` in the project configuration. Review the change set and account costs before confirming a deployment. After deployment, get the frontend API values from the CloudFormation stack outputs:

```bash
aws cloudformation describe-stacks \
  --stack-name alora-foundation \
  --region ap-southeast-2 \
  --query 'Stacks[0].Outputs[*].[OutputKey,OutputValue]' \
  --output table
```

The output names map to frontend variables as follows:

| Frontend variable | CloudFormation output |
| --- | --- |
| `VITE_API_BASE_URL` | `PostOfficeApiUrl` |
| `VITE_DONATIONS_API_URL` | `DonationsApi` |
| `VITE_SUBSCRIPTIONS_API_URL` | `SubscriptionsApi` |
| `VITE_IMPACT_API_URL` | `ImpactApi` |
| `VITE_COGNITO_CLIENT_ID` | `CognitoUserPoolClientId` |
| `VITE_COGNITO_REGION` | AWS region, currently `ap-southeast-2` |

## Configure the frontend

`frontend/.env.example` is the template. For local development, put values in `frontend/.env.local`. For the deployed website, add the same variables in **AWS Amplify → Alora app → Environment variables**, for the `production` environment, then start a new deployment. Amplify builds the frontend from the repository root using `amplify.yml` and publishes `frontend/dist`.

```dotenv
VITE_API_BASE_URL=<PostOfficeApiUrl output>
VITE_DONATIONS_API_URL=<DonationsApi output>
VITE_SUBSCRIPTIONS_API_URL=<SubscriptionsApi output>
VITE_IMPACT_API_URL=<ImpactApi output>
VITE_COGNITO_REGION=ap-southeast-2
VITE_COGNITO_CLIENT_ID=<CognitoUserPoolClientId output>
VITE_EMAIL_UPDATES_ENABLED=false
```

These `VITE_*` values are included in the browser bundle. API URLs, Cognito region, and the public Cognito client ID are configuration, not credentials. **Never put AWS access keys, database credentials, or private service keys in a `VITE_*` variable.** Keep `.env.local` out of Git and do not upload it to the repository. `.env.example` contains names and safe placeholders only.

Email signups are stored only after explicit consent. Leave `VITE_EMAIL_UPDATES_ENABLED=false` while Amazon SES production access is pending. AWS SES sandbox mode only sends to verified recipient addresses. After AWS grants production access and the sender identity is verified, change the variable to `true` in Amplify and redeploy.

## SES review information

Amazon SES is used for the weekly impact digest, pickup confirmations, and urgent wedding-food alerts sent to verified NGOs that enabled local alerts. AWS may ask for this information in the production access review:

- **Website/application:** `https://alora.amplify.app`
- **Mail type:** Marketing, because the weekly digest is an opt-in newsletter. The other messages are operational notifications triggered by a pickup or an NGO's saved alert preference.
- **Volume:** State the expected volume honestly. The current hackathon proposal estimates about **20–25 weekly digest recipients per week**, plus a small number of event-triggered notifications.
- **Recipient source:** People enter their address and check the consent box on Alora. No purchased or scraped list is used.
- **Unsubscribe:** Each weekly digest includes a unique unsubscribe link. The unsubscribe endpoint deactivates that address in DynamoDB. Operational messages are sent only for the pickup or alert preference described above.
- **Bounce/complaint handling:** SES account suppression is enabled for bounces and complaints. Check the SES suppression list and delivery metrics; do not intentionally send to suppressed addresses.
- **Sample content:** A weekly summary of live Alora counts for available food, completed pickups, and wedding rescues, with a link back to Alora and an unsubscribe link. Pickup emails confirm a completed collection. NGO alerts describe an urgent local wedding-food offer and link to Alora.

It is fine to explain that Alora is a hackathon proposal and demo, as long as that is the real context. Describe the product and its actual consent, unsubscribe, volume, and bounce/complaint processes; do not present demo-only or unbuilt protections as already operating. AWS makes the approval decision.

## Local API emulation

```bash
sam local start-api --template infrastructure/template.yaml
```

SAM runs the API and Lambda functions locally. It does not create or emulate the DynamoDB tables, so data-backed routes need the project tables to exist in AWS. See [the API contracts](docs/api-contracts.md) for route behavior and authentication requirements.

## Project notes

- Food offers and account-owned data are associated with verified Cognito user IDs. Public food discovery does not reveal donor or claimer contact details.
- Protected actions open the same email/password account flow, with a choice to sign in or create an account. After email confirmation, Alora returns the person to the action they started.
- NGO applications require a manual review. A pending application does not grant NGO claim or alert access.
- Weekly digest emails use SES and are subject to SES identity verification and production access.
- The Post Office and Community Board retain separate routes and data partitions.

## More documentation

- [Architecture and security boundaries](docs/architecture.md)
- [API contracts](docs/api-contracts.md)
- [Development workflow](docs/development-workflow.md)
- [Post Office integration](docs/postoffice-integration.md)
