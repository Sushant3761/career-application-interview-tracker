# Current Repository Structure

This document reflects the checked-in layout as of the CareerOS MVP dashboard and frontend integration. Roadmap-only folders are intentionally not shown as implemented modules.

```text
.
├── backend/
│   ├── config/              # Environment schema, constants
│   ├── database/            # SQLite connection and schema
│   ├── middleware/          # Authentication, validation, errors, rate limits
│   ├── modules/
│   │   ├── applications/    # Application CRUD and status transitions
│   │   ├── auth/            # Registration, login, refresh, logout
│   │   ├── dashboard/       # User-scoped aggregate statistics and activity
│   │   ├── deadlines/       # Deadline listing and creation
│   │   ├── eligibility/     # Profile vs verified requirement evaluation
│   │   ├── jd-intelligence/ # Staged JD extraction and explicit confirmation
│   │   ├── requirements/    # Requirement CRUD and provenance
│   │   ├── skills/          # Read-only skill-gap analysis
│   │   └── users/           # Profile and recorded skills
│   ├── services/            # Shared audit and logging services
│   ├── utils/               # JWT and supporting utilities
│   ├── app.ts               # Express middleware and route registration
│   └── server.ts            # API process entry point
├── docs/                    # Architecture, API/OpenAPI, security, roadmap
├── frontend/
│   ├── src/                  # React application, API client, styles and types
│   ├── index.html
│   ├── tsconfig.json
│   └── vite.config.mts
├── tests/
│   ├── data_integrity/
│   ├── integration/
│   ├── security/
│   └── unit/
├── archive/                 # Isolated legacy crawler archive
├── .env.example
├── package.json
└── tsconfig.json
```

Interview preparation, interview-round management, a question bank, action center, analytics, document uploads, notifications, and deployment infrastructure remain roadmap items rather than implemented modules.
