# Architecture

Alora is a year-round community platform with FoodShare, community notes, and impact pages. The Winter Post Office API is an optional AWS-backed module; the page falls back to browser storage when its API URL is not configured or reachable.

The frontend is a React, Vite, TypeScript, and Tailwind application. AWS SAM provisions API Gateway, Python AWS Lambda, and a pay-per-request DynamoDB table for Post Office notes, likes, and replies. The health endpoint is stateless and does not require AWS resources. Future identity uses Cognito; donation and verified impact records belong in DynamoDB; uploaded media may use S3. CloudWatch provides operational logs and monitoring. Amplify can host the frontend in a later phase.

No AWS resources or credentials are created by this foundation. Keep personal identity private by default in donation message integrations and explicitly model anonymous, person, and organization display modes.
