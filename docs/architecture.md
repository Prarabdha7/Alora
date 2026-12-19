# Architecture

Alora is a year-round community platform with two separately owned modules. FoodShare, impact reporting, and AWS integration are owned by the core project. PostOffice and its message board are independently developed by a teammate. Frontend routes reserve space for each without implementing teammate-owned workflows.

The frontend is a React, Vite, TypeScript, and Tailwind application. The API foundation uses API Gateway and Python AWS Lambda, provisioned through AWS SAM. Cognito User Pools issue user tokens; API Gateway protects donation creation and owner-specific reads. Donation discovery and health remain public. Donation and verified impact records belong in DynamoDB; uploaded media may use S3. CloudWatch provides operational logs and monitoring. Amplify can host the frontend in a later phase.

Keep personal identity private by default in donation message integrations and explicitly model anonymous, person, and organization display modes. Donation ownership is tied to the Cognito subject, not to a caller-supplied user ID. The browser client has no client secret. Never put AWS credentials or Cognito secrets in the frontend.
