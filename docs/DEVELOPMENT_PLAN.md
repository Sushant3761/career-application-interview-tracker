# Phase Development Plan & Roadmap

> **Phase Development Rule:** Build ONLY ONE PHASE AT A TIME. For each phase: Inspect → Plan → Implement → Test → Security audit → Data-integrity audit → Manual verification → Documentation → STOP. Wait for explicit user approval before beginning the next phase (`START PHASE X`).

---

## Roadmap Overview

```mermaid
flowchart TD
    P0["Phase 0: Architecture & Security Foundation (COMPLETED)"]
    P1["Phase 1: Authentication & User Profile"]
    P2["Phase 2: Application Management"]
    P3["Phase 3: Deadline & Reminder Engine"]
    P4["Phase 4: Eligibility Engine"]
    P5["Phase 5: Job Description Intelligence"]
    P6["Phase 6: Skill Gap Analysis"]
    P7["Phase 7: Interview Preparation"]
    P8["Phase 8: Interview Round Tracker"]
    P9["Phase 9: Question Bank"]
    P10["Phase 10: Daily Action Center"]
    P11["Phase 11: Analytics"]
    P12["Phase 12: Document Management"]
    P13["Phase 13: AI Career Assistant"]
    P14["Phase 14: Notifications"]
    P15["Phase 15: Production Security Audit"]
    P16["Phase 16: Production Deployment"]

    P0 --> P1 --> P2 --> P3 --> P4 --> P5 --> P6 --> P7 --> P8 --> P9 --> P10 --> P11 --> P12 --> P13 --> P14 --> P15 --> P16
```

---

## Testing & Verification Criteria (Mandatory Across All Phases)

Every phase implementation MUST provide and pass:
1. **Unit Tests:** Verify business logic, models, state transitions, hashing, algorithms.
2. **Integration Tests:** Verify HTTP API endpoints, database transactions, request/response payload contracts.
3. **Security Tests:** Verify authentication token validation, rate limiters, input sanitization, and server-side resource ownership checks (`resource.userId === authenticatedUser.id`).
4. **Data-Integrity Tests:** Verify provenance metadata tagging, atomic audit log transaction rollbacks, and zero hallucinated defaults.

> **Quality Standard:** 100% of test suites passing with zero skipped or mocked failures.

---

## Detailed Phase Breakdown

### Phase 0 — Architecture & Security Foundation
- **Status:** COMPLETED

### Phase 1 — Authentication & User Profile
- **Status:** COMPLETED
- **Focus:** User Registration, Login, Refresh Token, Logout, Password Hashing (`bcrypt`), JWT HS256 Security, Profile Management (Skills, Degree, Branch, CGPA, Resume links), Rate limiting, Authorization Middleware.
- **Testing Gate:** Unit (hashing/JWT), Integration (register/login/refresh/logout APIs), Security (cross-user isolation, brute force rate limit), Data-Integrity (audit logs on profile update).

### Phase 2 — Application Management
- **Status:** COMPLETED
- **Focus:** CRUD applications, status state machine (`SAVED` → `APPLYING` → `APPLIED` → `OA` → `TECHNICAL_INTERVIEW` → `HR_INTERVIEW` → `OFFER` / `REJECTED` / `WITHDRAWN` / `EXPIRED`), full provenance recording, atomic audit transaction on all modifications.
- **Testing Gate:** Unit (state machine transitions), Integration (App CRUD APIs), Security (IDOR ownership validation), Data-Integrity (atomic audit log rollback).

### Phase 3 — Deadline & Reminder Engine
- **Status:** COMPLETED (implementation and existing test suites verified in the full run).
- **Focus:** Application/OA/Interview/Document deadlines, factual timeframe filtering (`Today`, `Tomorrow`, `Next 3 days`, `Next 7 days`, `Later`, `Overdue`). Marking unknown deadlines explicitly (`DEADLINE NOT PROVIDED`).
- **Testing Gate:** Unit (timeframe date math), Integration (Deadline APIs), Security (user isolation), Data-Integrity (no invented deadlines).

### Phase 4 — Eligibility Engine
- **Status:** COMPLETED (implementation and existing test suites verified in the full run).
- **Focus:** Application requirements storage, matching algorithm (`ELIGIBLE`, `NOT ELIGIBLE`, `UNCLEAR`, `NOT ENOUGH INFORMATION`). Evidence-based provenance display.
- **Testing Gate:** Unit (matching logic), Integration (Eligibility API), Security (ownership check), Data-Integrity (provenance metadata).

### Phase 5 — Job Description Intelligence
- **Status:** COMPLETED (implementation and existing test suites verified in the full run).
- **Focus:** Staged JD parsing, candidate requirement extraction preview UI (`human_verified: false`), explicit user verification step before persistence (`human_verified: true`).
- **Testing Gate:** Unit (parser extraction), Integration (Staged preview & confirm APIs), Security (input sanitization), Data-Integrity (explicit user confirmation requirement).

### Phase 6 — Skill Gap Analysis
- **Status:** COMPLETED (unit, integration, security, and data-integrity tests passed in the final full-suite run).
- **Focus:** Profile skills vs Job requirements comparison (`Matched`, `Partially matched`, `Missing`, `Unknown`). Zero assumed skill assertions.
- **Endpoint:** `GET /api/v1/applications/:id/skill-gap`
- **Authentication:** Bearer JWT required. Server-side ownership verification via `ApplicationService.getApplicationById(userId, applicationId)`.
- **Authorization:** Returns 404 if application does not exist or belongs to another user.
- **Matching Operators Implemented:**
  - `EXACT_MATCH` — Case-insensitive, trimmed equality.
  - `CONTAINS` — Word-boundary token matching. Java ≠ JavaScript, C ≠ CSS.
  - `IN_SET` — Case-insensitive membership in discrete set (comma, semicolon, or pipe-delimited).
  - `CONTAINS_ALL` — All skills required. Fully matched → `MATCHED`, partially → `PARTIALLY_MATCHED`, none → `MISSING`.
  - `CONTAINS_ANY` — At least one alternative required. One or more present → `MATCHED`, none → `MISSING`.
- **Unknown Classification Policy:** Any requirement with `human_verified = false` is immediately classified as `UNKNOWN`, regardless of user profile content. Unsupported operators are also `UNKNOWN`.
- **Data Integrity:** Read-only endpoint. No database writes, no audit log entries generated.
- **userEvidence:** Contains only actual strings recorded in the user's `skills_list` that satisfy the matching rule. `null` when no evidence exists. Never fabricated.
- **Provenance:** Each item preserves the original requirement's `requirementId`, `sourceType`, `humanVerified`, `operator`, `isMandatory`. Top-level `sourceType` is `SYSTEM_CALCULATED`.
- **New Files:** `backend/modules/skills/skills.service.ts`, `backend/modules/skills/skills.controller.ts`, `backend/modules/skills/skills.routes.ts`
- **Route Registration:** `app.use('/api/v1/applications/:id/skill-gap', skillsRoutes)` with `mergeParams: true` in the router.
- **Testing Gate:** Unit (skill comparator, all 5 operators, edge cases, provenance), Integration (HTTP endpoint, response structure, classification), Security (ownership isolation, JWT validation, SQL injection, no info leakage), Data-Integrity (no mutation, no audit logs, snapshot invariance, zero fabrication).
- **Frontend:** The current CareerOS MVP now includes a React client for application tracking and eligibility/skill-gap evaluation. This UI is a separate MVP integration layer; Phase 6's API and analysis behavior remain the scope described above.

### Phase 7 — Interview Preparation
- **Focus:** Per-application prep plans (DSA, CS Fundamentals, System Design, Behavioral), topic status state transitions.
- **Testing Gate:** Unit (prep item states), Integration (Prep APIs), Security (ownership check), Data-Integrity (provenance recording).

### Phase 8 — Interview Round Tracker
- **Focus:** Track individual rounds, outcomes (`PASSED`, `FAILED`, `CANCELLED`), notes. User controls all outcomes (no auto-pass/fail).
- **Testing Gate:** Unit (round outcome states), Integration (Interview round APIs), Security (user isolation), Data-Integrity (user-controlled outcomes).

### Phase 9 — Question Bank
- **Focus:** Reusable question repository, topic tagging, company/role attribution provenance (`SOURCE UNKNOWN` if omitted).
- **Testing Gate:** Unit (question filtering), Integration (Question bank APIs), Security (user isolation), Data-Integrity (unknown source marking).

### Phase 10 — Daily Action Center
- **Focus:** Task generation derived strictly from real deadlines, interviews, incomplete prep, and missing skills. No fake tasks. Every task references its explicit reason and source application ID.
- **Testing Gate:** Unit (task generator), Integration (Action center API), Security (user isolation), Data-Integrity (source reference links).

### Phase 11 — Analytics
- **Focus:** Factual career metrics dashboard (conversion rates, application counts, active rounds). No predictions or outcome estimations.
- **Testing Gate:** Unit (metrics calculation), Integration (Analytics API), Security (user isolation), Data-Integrity (factual metrics verification).

### Phase 12 — Document Management
- **Focus:** Secure document storage (Resumes, Cover Letters, Certificates), application version mapping. File size (10MB max) & magic-byte validation. Path traversal prevention.
- **Testing Gate:** Unit (magic byte checker), Integration (Upload & Download APIs), Security (path traversal & ownership checks), Data-Integrity (audit log generation).

### Phase 13 — AI Career Assistant
- **Focus:** Read-only Assistant using factual user database to generate grounded preparation advice and answer questions with explicit uncertainty warnings.
- **Testing Gate:** Unit (prompt grounding), Integration (AI assistant API), Security (read-only restriction), Data-Integrity (uncertainty reporting).

### Phase 14 — Notifications
- **Focus:** Real event notification engine (Browser, Email, Calendar). Only notify based on real stored events.
- **Testing Gate:** Unit (trigger logic), Integration (Notification APIs), Security (user isolation), Data-Integrity (no fake notifications).

### Phase 15 — Production Security Audit
- **Focus:** Full penetration test, OWASP vulnerability scan, rate limiting, SQLi/XSS/CSRF checks, audit trail verification.
- **Testing Gate:** Automated & manual security penetration test suite.

### Phase 16 — Production Deployment
- **Focus:** Production database, HTTPS, environment secrets, backups, monitoring setup.
- **Testing Gate:** Production smoke test, zero mock/test data verification.
