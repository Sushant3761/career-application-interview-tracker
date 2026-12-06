# Personal Career Application & Interview Tracker

> **CareerOS MVP:** React and TypeScript frontend with an Express API for authentication, applications, verified eligibility and skill-gap checks, dashboard statistics, and deadlines. Interview-round, preparation, and question-bank features remain outside the current MVP.

---

## 1. Project Purpose & Core Architecture Principles

**CareerOS** is a full-stack career tracker for individuals to record and manage applications, deadlines, and verified eligibility requirements without automatic job submissions or inferred outcomes.

### Core Principles
1. **Personal Tracker**: 
   - NO automatic job discovery or crawling
   - NO automatic application submissions
   - NO automatic status changes or inferred state changes
   - NO fake, sample, or hallucinated application data
2. **Server-Side Ownership Enforcement**:
   - Authentication enforced via short-lived JWT (15m access token) and HTTP refresh tokens (7d).
   - Every application query and mutation checks server-side: `application.userId === authenticatedUser.id`.
   - Access attempts to resources owned by another user return `404 NOT_FOUND` to prevent information leaks.
3. **Data Provenance & Non-Hallucination**:
   - Standard provenance tracking tags: `USER_PROVIDED`, `SOURCE_PROVIDED`, `AI_EXTRACTED`, `SYSTEM_CALCULATED`, `UNKNOWN`.
   - Explicit unknown values (`UNKNOWN` / `null`) are preserved; no dummy defaults generated.
4. **Immutable Audit Logging**:
   - Every mutation (`CREATE`, `UPDATE`, `STATUS_CHANGE`) writes an insert-only record to `audit_logs`.
   - Mutations and audit logging are executed in an **atomic database transaction** (`BEGIN TRANSACTION` ... `COMMIT` / `ROLLBACK`).

---

## 2. Completed Phase Modules

### Phase 0 — Architecture & Security Foundation
- Canonical SQLite Database Schema DDL (`backend/database/schema.sql`).
- Architecture, ER Diagram, API Specification, and Security Documentation.

### Phase 1 — Authentication & User Profile
- Secure registration (`POST /api/v1/auth/register`) with `bcrypt` (cost 12) password hashing.
- Secure login (`POST /api/v1/auth/login`) with JWT HS256 access tokens & refresh tokens.
- Token refresh (`POST /api/v1/auth/refresh`) and Logout (`POST /api/v1/auth/logout`) token revocation.
- User Profile management (`GET /api/v1/users/me`, `PUT /api/v1/users/me`).

### Phase 2 — Application Management
- Secure Application CRUD API (`/api/v1/applications`):
  - `GET /api/v1/applications` (List applications with pagination, search, status, and company filtering)
  - `POST /api/v1/applications` (Create application with initial status `SAVED`)
  - `GET /api/v1/applications/:id` (Retrieve application by ID with strict ownership validation)
  - `PUT /api/v1/applications/:id` (Update application details)
  - `PATCH /api/v1/applications/:id/status` (Update application status with state machine validation)
- Server-side State Machine Enforcement (`backend/config/constants.ts`):
  - Progression: `SAVED` → `APPLYING` → `APPLIED` → `OA` → `TECHNICAL_INTERVIEW` → `HR_INTERVIEW` → `OFFER`
  - Terminal Statuses: `REJECTED`, `WITHDRAWN`, `EXPIRED`
  - Strict rejection of invalid status transitions (e.g. `APPLIED` → `SAVED` or `REJECTED` → `SAVED`).

---

## 3. API Summary & Endpoint Reference

| Endpoint | Method | Authentication | Description |
|---|---|---|---|
| `/api/v1/auth/register` | POST | Public | Register new user account |
| `/api/v1/auth/login` | POST | Public | Authenticate user & receive JWT |
| `/api/v1/auth/refresh` | POST | Public | Refresh access token using valid refresh token |
| `/api/v1/auth/logout` | POST | Bearer JWT | Revoke refresh token & end session |
| `/api/v1/users/me` | GET | Bearer JWT | Retrieve user profile & skills |
| `/api/v1/users/me` | PUT | Bearer JWT | Update user profile & skills |
| `/api/v1/applications` | GET | Bearer JWT | List user's applications (filtered & paginated) |
| `/api/v1/applications` | POST | Bearer JWT | Create new application record |
| `/api/v1/applications/:id` | GET | Bearer JWT | Retrieve single application details |
| `/api/v1/applications/:id` | PUT | Bearer JWT | Update application details |
| `/api/v1/applications/:id/status` | PATCH | Bearer JWT | Update application status (state machine checked) |
| `/api/v1/applications/:id/skill-gap` | GET | Bearer JWT | Compare recorded profile skills with verified application skill requirements |
| `/api/v1/applications/:id/eligibility` | GET | Bearer JWT | Evaluate verified requirements against recorded profile information |
| `/api/v1/dashboard` | GET | Bearer JWT | Return per-user application, status, deadline, and recent activity summaries |
| `/api/v1/deadlines` | GET/POST | Bearer JWT | List and add application deadlines |

The OpenAPI 3.1 contract for the implemented endpoints is in [`docs/openapi.yaml`](docs/openapi.yaml), with additional behavior and provenance details in [`docs/API_SPECIFICATION.md`](docs/API_SPECIFICATION.md).

---

## 4. How to Run & Verify

### Install Dependencies
```bash
npm install
```

### Configure and start the API
Copy `.env.example` to `.env` for local development. Set `NODE_ENV` explicitly in every environment. Production requires distinct, independently generated JWT secrets of at least 64 characters; generate each with a cryptographically secure random generator (for example, run `openssl rand -hex 32` twice) and store them in the hosting provider's secret manager. Never use the example values in production or commit real secrets. Production also requires HTTPS frontend origins in `ALLOWED_ORIGINS` and rejects localhost origins. `BCRYPT_ROUNDS` must be an integer from 10 through 15. Access-token lifetime is capped at one hour and refresh-token lifetime at 30 days. `.env` is ignored by Git. The database path defaults to `career_tracker.db` in the project directory.

For local development, start the API with `npm run dev:backend`. For production, run `npm run build` before startup. The backend build packages `schema.sql` beside the compiled database module, and `npm start` runs `node dist/server.js`; it does not require `ts-node` or other development dependencies. Build the complete artifact before installing runtime-only dependencies.

```bash
npm run dev:backend
```

In a second terminal, start the React frontend at `http://localhost:5173`. Its Vite development proxy forwards `/api` requests to the backend on port 3000.

```bash
npm run dev:frontend
```

### Build the backend and frontend
```bash
npm run build
```

### Run Automated Test Suite
Runs unit, integration, security, and data-integrity tests:
```bash
npm test
```

`npm run build` typechecks and builds both backend and frontend. The frontend build is written to `dist/frontend`; in production mode the Express server serves those static assets when the build exists. No lint script is configured.

---

## 5. Technology Stack
- **Backend Core**: Node.js, Express, TypeScript
- **Frontend**: React, TypeScript, Vite
- **Database**: `better-sqlite3` (with parameterized query protection and foreign keys enabled)
- **Authentication**: `jsonwebtoken` (JWT HS256), `bcryptjs` (12 rounds)
- **Validation**: Zod schema validation middleware
- **Security**: Helmet, CORS, Express Rate Limiting
- **Testing**: Jest, Supertest
