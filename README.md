# Personal Career Application & Interview Tracker

> **Phase 2 Complete:** Personal Career Application & Interview Tracker with secure User Authentication, Profile Management, and Application Management with Server-Side Ownership Enforcement and Immutable Audit Logging.

---

## 1. Project Purpose & Core Architecture Principles

The **Personal Career Application & Interview Tracker** is a secure, modular, production-grade web application built for individuals to manually record, organize, track, and manage their job applications and interview processes.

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

---

## 4. How to Run & Verify

### Install Dependencies
```bash
npm install
```

### Run Automated Test Suite
Runs unit, integration, security, and data integrity tests (100% passing required):
```bash
npm test
```

### Run Manual Verification Script
Executes full 13-step verification flow:
```bash
npx ts-node scratch/manual_verification.ts
```

---

## 5. Technology Stack
- **Backend Core**: Node.js, Express, TypeScript
- **Database**: SQLite3 (with parameterized query protection and foreign keys enabled)
- **Authentication**: `jsonwebtoken` (JWT HS256), `bcrypt` (12 rounds)
- **Validation**: Zod schema validation middleware
- **Security**: Helmet, CORS, Express Rate Limiting
- **Testing**: Jest, Supertest
