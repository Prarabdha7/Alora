# Architecture

Alora is a year-round community platform with FoodShare, community notes, and impact pages. The Winter Post Office, FoodShare, and email opt-in can use AWS APIs; browser sample mode is used when the matching frontend API URL is unset.

The frontend is a React, Vite, TypeScript, and Tailwind application. AWS SAM provisions API Gateway and Python Lambda functions. Cognito protects donation creation, donor-specific views, FoodShare interest requests, and Post Office writes; public donation discovery, note reads, email opt-in, and health do not require sign-in. FoodShare interest requests share a confirmed account email with the offering owner only after the requester explicitly agrees. Impact signups are stored as opt-ins; email delivery is not configured. DynamoDB tables use on-demand billing, deletion protection, and retention policies. Uploaded media may use S3. CloudWatch provides operational logs and monitoring. Amplify can host the frontend in a later phase.

Keep personal identity private by default in donation message integrations and explicitly model anonymous, person, and organization display modes. Donation ownership is tied to the Cognito subject, not to a caller-supplied user ID. The browser client has no client secret. Never put AWS credentials or Cognito secrets in the frontend.
