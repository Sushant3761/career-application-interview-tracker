# System Folder Structure & Modular Architecture

> **Architecture Requirement:** Clean separation between independent business modules, middleware, database layer, shared services, and frontend UI components.

---

## 1. Directory Tree Layout

```text
c:\Users\singh\Downloads\Automatic Job Application Bot\
│
├── frontend/                     # Client Application (React / TypeScript)
│   ├── public/
│   ├── src/
│   │   ├── components/           # Reusable UI elements (Button, Modal, Card, Table)
│   │   ├── pages/                # Page views (Dashboard, Applications, Interviews)
│   │   ├── layouts/              # Navigation & App Layouts
│   │   ├── hooks/                # Custom React hooks
│   │   ├── services/             # API HTTP client integration
│   │   ├── utils/                # Formatting & display helpers
│   │   └── types/                # Frontend TypeScript interface definitions
│   └── package.json
│
├── backend/                      # Core Modular Backend Server
│   ├── config/                   # Config, secrets validator, & env schema
│   │   ├── env.ts
│   │   └── constants.ts
│   ├── database/                 # Database initialization & migrations
│   │   ├── db.ts
│   │   └── schema.sql
│   ├── middleware/               # Cross-cutting HTTP middleware
│   │   ├── auth.middleware.ts
│   │   ├── ownership.middleware.ts
│   │   ├── error.middleware.ts
│   │   ├── rateLimiter.middleware.ts
│   │   └── validation.middleware.ts
│   ├── services/                 # Cross-module shared services
│   │   ├── logger.service.ts
│   │   ├── audit.service.ts
│   │   └── ai.service.ts         # Sandboxed AI Extraction helper
│   ├── utils/                    # Helper functions (hashing, dates, crypto)
│   └── modules/                  # Business Logic Domain Modules
│       ├── auth/                 # Register, Login, Token generation
│       ├── users/                # User Profile, Skills, Education
│       ├── applications/         # Application CRUD, Status transitions, Auditing
│       ├── deadlines/            # Deadline & Reminder Calculation Engine
│       ├── eligibility/          # Requirements vs Profile Evaluation Engine
│       ├── requirements/         # Job requirement records & provenance
│       ├── skills/               # Skill gap comparator
│       ├── preparation/          # Interview preparation tracking
│       ├── interviews/           # Interview round records & outcomes
│       ├── questions/            # Question bank & topic tagger
│       ├── action-center/        # Task & daily action generator
│       ├── analytics/            # Factual career metrics calculator
│       ├── documents/            # File upload, versioning, storage
│       └── audit/                # Audit history viewer service
│
├── archive/                      # Isolated Legacy Code Archive
│   └── legacy-crawler/           # Archived old crawler bot files (isolated from build)
│       ├── src/
│       └── tests/
│
├── tests/                        # Automated Test Suites
│   ├── unit/                     # Business logic unit tests
│   ├── integration/              # API route & Authz integration tests
│   ├── security/                 # OWASP, Rate Limit, & Isolation tests
│   └── fixtures/                 # Test dataset fixtures
│
├── docs/                         # Phase 0 Architecture & Engineering Docs
│   ├── ARCHITECTURE.md
│   ├── ER_DIAGRAM.md
│   ├── API_SPECIFICATION.md
│   ├── SECURITY_CHECKLIST.md
│   ├── FOLDER_STRUCTURE.md
│   └── DEVELOPMENT_PLAN.md
│
├── README.md
├── .env.example
├── package.json
└── tsconfig.json
```

---

## 2. Legacy Crawler Isolation & Archival Plan

The workspace originally contained legacy automated application bot scripts (`src/sources/lever.ts`, etc.).
- **Isolation Principle:** The platform is **NOT** an automatic job-application bot.
- **Build Isolation:** `tsconfig.json` and module root resolution are scoped strictly to `backend/` and `frontend/`.
- **Archival Strategy:** In Phase 1 initial file organization, legacy crawler files in `src/` will be safely relocated to `archive/legacy-crawler/` to prevent any accidental imports, namespace collisions, or dependency contamination.
