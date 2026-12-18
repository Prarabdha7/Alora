# Architecture

Alora is a year-round community platform with two separately owned modules. FoodShare, impact reporting, and AWS integration are owned by the core project. PostOffice and its message board are independently developed by a teammate. Frontend routes reserve space for each without implementing teammate-owned workflows.

The frontend is a React, Vite, TypeScript, and Tailwind application. The API foundation uses API Gateway and Python AWS Lambda, provisioned through AWS SAM. The health endpoint is stateless and does not require AWS resources. Future identity uses Cognito; donation and verified impact records belong in DynamoDB; uploaded media may use S3. CloudWatch provides operational logs and monitoring. Amplify can host the frontend in a later phase.

No AWS resources or credentials are created by this foundation. Keep personal identity private by default in donation message integrations and explicitly model anonymous, person, and organization display modes.
