# Personal Career Application & Interview Tracker - Architecture Document

> **Platform Principle:** SECURITY → DATA INTEGRITY → AUTHENTICITY → CORRECTNESS → AUDITABILITY → USABILITY

---

## 1. System Overview

The **Personal Career Management Platform** is a secure, modular, production-grade web application designed for users to manually record, track, organize, and analyze their job applications, eligibility requirements, interview processes, skill gaps, preparation plans, and career documents.

The platform explicitly rejects automatic job application crawling or automated bot submissions. All data in the system represents factual user records or verified sources, with strict distinction between User-Provided, Source-Provided, System-Calculated, and AI-Extracted information.

---

## 2. High-Level System Architecture

```mermaid
flowchart TD
    subgraph Client ["Frontend Layer (React / TypeScript)"]
        UI["UI Components & Pages"]
        State["Client State & Auth Store"]
        APIClient["API Client Services (Axios / Fetch)"]
    end

    subgraph API Gateway / Security ["Middleware & Gateway Layer"]
        RateLimiter["Rate Limiter Middleware"]
        HelmetHeader["Security Headers (Helmet)"]
        AuthMiddleware["JWT Authentication Middleware"]
        OwnershipMiddleware["Resource Ownership / Authorization Middleware"]
        InputVal["Request Validation (Zod Schema)"]
    end

    subgraph Backend ["Modular Backend Layer (Node.js / Express / TypeScript)"]
        AuthModule["Auth Module"]
        UserModule["User & Profile Module"]
        AppModule["Applications Module"]
        DeadlineModule["Deadline Engine"]
        EligModule["Eligibility Engine"]
        SkillModule["Skill Gap Module"]
        PrepModule["Interview Prep Module"]
        RoundModule["Interview Round Module"]
        QuestionModule["Question Bank Module"]
        ActionModule["Action Center Module"]
        AnalyticsModule["Analytics Module"]
        DocModule["Document Manager"]
        AIModule["AI Assistant Module (Sandboxed)"]
        AuditModule["Immutable Audit Module"]
    end

    subgraph Storage ["Data & Storage Layer"]
        DB[(SQLite Database)]
        DocStore["Encrypted Document Storage"]
        AuditStore[(Immutable Audit Log Table)]
    end

    UI --> State
    State --> APIClient
    APIClient --> RateLimiter
    RateLimiter --> HelmetHeader
    HelmetHeader --> AuthMiddleware
    AuthMiddleware --> OwnershipMiddleware
    OwnershipMiddleware --> InputVal

    InputVal --> Backend

    Backend --> DB
    Backend --> DocStore
    Backend --> AuditStore
```

---

## 3. Core Architectural Principles & Strategies

### 3.1 Non-Hallucination & Provenance Strategy
- **Field Provenance Tagging:** Every data entity field that accepts external or AI-derived information stores metadata tags:
  - `source_type`: `USER_PROVIDED` | `SOURCE_PROVIDED` | `AI_EXTRACTED` | `SYSTEM_CALCULATED` | `UNKNOWN`
  - `source_url`: URL reference where applicable.
  - `human_verified`: `true` | `false`
  - `verified_at`: ISO Timestamp when verified by the user.
- **Provenance Standard Definitions:**
  - `USER_PROVIDED`: Data directly keyed in by the user.
  - `SOURCE_PROVIDED`: Factual info copied directly from an official job posting or company portal.
  - `AI_EXTRACTED`: Information parsed by LLM/AI from job descriptions or resumes (`human_verified = false` by default).
  - `SYSTEM_CALCULATED`: Computed values (e.g. eligibility status, overdue flags).
  - `UNKNOWN`: Information not provided or unavailable.
- **Fallback Rule:** Missing fields display `UNKNOWN`, `NOT PROVIDED`, or `NOT VERIFIED`. The system **never** generates plausible defaults or placeholder data.

### 3.2 Data Integrity & Confirmation Flow
- No silent modifications permitted.
- AI extractions are staged in a transient preview state (`human_verified: false`).
- Mutation requires an explicit user confirmation POST/PUT payload before persistence:
  ```text
  Raw Input (JD / User Upload) → Extraction Engine → Staged Preview → User Verification UI → Save API Call
  ```

### 3.3 Security & Authorization Strategy
- **Authentication & Token Management:**
  - **Password Hashing:** `bcrypt` with cost factor = 12.
  - **JWT Algorithm:** `HS256` (HMAC with SHA-256).
  - **Access Token:** Short-lived JWT (15-minute expiration) sent in `Authorization: Bearer <token>` header.
  - **Refresh Token:** Long-lived token (7-day expiration) hashed and stored in database table `REFRESH_TOKENS`.
  - **Token Revocation & Logout:** Logout marks `revoked_at = NOW()` on the refresh token row in database.
- **Server-Side Authorization:** Every non-auth endpoint enforces ownership check:
  ```typescript
  if (resource.userId !== authenticatedUser.id) {
    throw new ForbiddenError("Access denied: You do not own this resource.");
  }
  ```
- **Defense-in-Depth:**
  - Input validation via Zod schemas.
  - SQL parameterization (zero string interpolation in SQL queries).
  - XSS encoding on output.
  - File upload sanitization (MIME-type check, magic bytes verification, file size limits).

### 3.4 Error-Handling Strategy (Honest Failure Model)
- **No Silent Fallbacks:** External service failures (AI providers, document parsers) return HTTP `503 Service Unavailable` or `500 Internal Server Error` with a structured error payload:
  ```json
  {
    "error": {
      "code": "SERVICE_UNAVAILABLE",
      "message": "The AI extraction service is currently unavailable. Please try again later.",
      "timestamp": "2026-10-03T09:30:00Z"
    }
  }
  ```
- Detailed stack traces are logged server-side and sanitized from API client responses.

### 3.5 Immutable Audit Strategy & Transactional Consistency
- The `audit_logs` table records every critical mutation (`CREATE`, `UPDATE`, `DELETE`, `STATUS_CHANGE`).
- **Atomic Transaction Mandate:** Every business mutation and its corresponding `audit_logs` insertion MUST execute inside a **single atomic database transaction**:
  ```text
  BEGIN TRANSACTION;
    INSERT/UPDATE target_table;
    INSERT INTO audit_logs;
  COMMIT; (or ROLLBACK on failure)
  ```
- Audit logs are insert-only and cannot be updated or deleted via API.

---

## 4. Environment Configuration Management

- Zero secrets allowed in Git repo.
- Environment variables managed via `.env` with strict runtime validation on application launch (`config/env.ts`).
- Standard config keys:
  - `NODE_ENV`: `development` | `test` | `production`
  - `PORT`: Server port
  - `DATABASE_URL`: Connection string
  - `JWT_ACCESS_SECRET`: Minimum 64-character entropy string
  - `JWT_REFRESH_SECRET`: Minimum 64-character entropy string
  - `JWT_ACCESS_EXPIRES_IN`: `15m`
  - `JWT_REFRESH_EXPIRES_IN`: `7d`
  - `BCRYPT_ROUNDS`: Cost factor (12)
  - `MAX_UPLOAD_SIZE_MB`: Max upload threshold (`10MB`)
  - `ALLOWED_ORIGINS`: CORS whitelist

---

## 5. Testing & Verification Strategy

- **Unit Tests (`tests/unit/`):** Business logic testing (eligibility evaluation, skill matching, authentication hashing, validation rules).
- **Integration Tests (`tests/integration/`):** API route testing, authentication middleware, authorization checks, ownership verification across different user sessions.
- **Security Tests (`tests/security/`):** Rate limiting tests, unauthorized access attempts, SQL injection payloads, XSS injection payloads, CSRF check.
- **Verification Rule:** Every phase completion requires passing 100% of test suites with zero skipped or mocked failures.
