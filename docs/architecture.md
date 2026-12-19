# Architecture

Alora is a year-round community platform with FoodShare, community notes, and impact pages. The Winter Post Office API is an optional AWS-backed module; the page falls back to browser storage when its API URL is not configured or reachable.

The frontend is a React, Vite, TypeScript, and Tailwind application. AWS SAM provisions API Gateway and Python Lambda functions. Cognito protects donation creation and owner-specific reads; public donation discovery and health do not require sign-in. Post Office notes, likes, and replies use a separate pay-per-request DynamoDB table and an unauthenticated API. Donation and verified impact records belong in DynamoDB; uploaded media may use S3. CloudWatch provides operational logs and monitoring. Amplify can host the frontend in a later phase.

Keep personal identity private by default in donation message integrations and explicitly model anonymous, person, and organization display modes. Donation ownership is tied to the Cognito subject, not to a caller-supplied user ID. The browser client has no client secret. Never put AWS credentials or Cognito secrets in the frontend.
