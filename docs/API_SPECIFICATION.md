# REST API Specification

> **Security & Integrity Standard:** All routes under `/api/v1` (except `/api/v1/auth/*`) require a valid Bearer JWT. Every resource retrieval or mutation verifies `resource.userId === authenticatedUser.id`.

---

## 1. Global API Conventions

### Base URL
`/api/v1`

### Global Header Requirements
```text
Authorization: Bearer <JWT_TOKEN>
Content-Type: application/json
```

### Standard Error Response Schema
```json
{
  "success": false,
  "error": {
    "code": "UNAUTHORIZED | FORBIDDEN | NOT_FOUND | VALIDATION_ERROR | SERVICE_UNAVAILABLE | CONFLICT",
    "message": "Human-readable description of error",
    "details": [],
    "timestamp": "2026-10-03T09:30:00.000Z"
  }
}
```

---

## 2. API Endpoints by Module

### 2.1 Auth & User Profile Module (`/auth`, `/users`)
- `POST /api/v1/auth/register`
  - Body: `{ email, password, fullName }`
  - Response: `{ success: true, accessToken, refreshToken, user }`
- `POST /api/v1/auth/login`
  - Body: `{ email, password }`
  - Response: `{ success: true, accessToken, refreshToken, user }`
- `POST /api/v1/auth/refresh`
  - Body: `{ refreshToken }`
  - Response: `{ success: true, accessToken, refreshToken }`
- `POST /api/v1/auth/logout`
  - Body: `{ refreshToken }`
  - Clears refresh token in DB (`revoked_at = NOW()`).
- `GET /api/v1/users/me`
  - Response: Factual user profile, education, graduation year, skills list.
- `PUT /api/v1/users/me`
  - Body: `{ fullName, degree, branch, graduationYear, cgpa, skills }`
  - Transactionally creates audit record for user profile update.

### 2.2 Applications Module (`/applications`)
- `GET /api/v1/applications`
  - Query params: `status`, `company`, `role`, `search`, `sortBy`, `order`, `page`, `limit`
  - Verified Ownership: Filters results strictly where `user_id = authenticatedUser.id`.
- `POST /api/v1/applications`
  - Body: `{ companyName, roleTitle, location, workMode, employmentType, jobUrl, applicationUrl, status, dateApplied, deadline, notes, referralInfo, resumeVersionId }`
  - Transactionally creates application record + initial audit entry.
- `GET /api/v1/applications/:id`
  - Verifies ownership (`app.user_id === authenticatedUser.id`).
- `PUT /api/v1/applications/:id`
  - Transactionally updates fields + creates audit record with old/new delta.
- `PATCH /api/v1/applications/:id/status`
  - Body: `{ status: "OA" | "TECHNICAL_INTERVIEW" | ... }`
  - Validates status state machine transitions (`SAVED` → `APPLYING` → `APPLIED` → `OA` | `TECHNICAL_INTERVIEW` | `HR_INTERVIEW` → `OFFER` | `REJECTED` | `WITHDRAWN` | `EXPIRED`).
  - Transactionally creates dedicated `STATUS_CHANGE` audit log.

### 2.3 Deadlines & Reminders Engine (`/deadlines`)
- `GET /api/v1/deadlines`
  - Query params: `timeframe: "today" | "tomorrow" | "next_3_days" | "next_7_days" | "later" | "overdue"`
- `POST /api/v1/deadlines`
  - Body: `{ applicationId, deadlineType, dueAt, description }`

### 2.4 Eligibility Engine & Requirements (`/applications/:id/requirements`, `/applications/:id/eligibility`)
- `GET /api/v1/applications/:id/requirements`
  - Verifies ownership (`app.user_id === authenticatedUser.id`).
  - Returns list of application requirements with category, operator, expected value, mandatory flag, provenance, and human verification state.
- `POST /api/v1/applications/:id/requirements`
  - Body: `{ reqCategory: "DEGREE" | "BRANCH" | "MIN_CGPA" | "GRADUATION_YEAR" | "SKILL" | "LOCATION" | "WORK_AUTHORIZATION" | "EXPERIENCE_YEARS", reqValue: string, operator?: "EXACT_MATCH" | "MINIMUM" | "MAXIMUM" | "CONTAINS" | "CONTAINS_ANY" | "CONTAINS_ALL" | "IN_SET", isMandatory?: boolean, sourceType?: "USER_PROVIDED" | "SOURCE_PROVIDED" | "AI_EXTRACTED" | "UNKNOWN", sourceUrl?: string, humanVerified?: boolean }`
  - Validates category/operator compatibility and creates requirement record with atomic audit log entry.
- `PUT /api/v1/applications/:id/requirements/:reqId`
  - Body: `{ reqCategory?, reqValue?, operator?, isMandatory?, sourceType?, sourceUrl?, humanVerified? }`
  - Updates requirement and logs transactionally.
- `DELETE /api/v1/applications/:id/requirements/:reqId`
  - Removes requirement and logs transactionally.
- `GET /api/v1/applications/:id/eligibility`
  - Evaluates user profile evidence against verified application requirements using strict decision precedence.
  - Excludes unverified requirements (`human_verified: false`) from canonical decision.
  - Returns: `{ success: true, data: { applicationId, userId, result: "ELIGIBLE" | "NOT_ELIGIBLE" | "UNCLEAR" | "NOT_ENOUGH_INFORMATION", evaluatedAt, sourceType: "SYSTEM_CALCULATED", summary, metRequirements: [], failedRequirements: [], missingRequirements: [], unclearRequirements: [], unverifiedRequirements: [] } }`

### 2.5 Job Description Intelligence (`/jd-intelligence`)
- `POST /api/v1/jd-intelligence/extract`
  - Body: `{ jobDescriptionText: string }`
  - Staging endpoint: Pure read-only extraction that does NOT mutate canonical requirements or application data.
  - Features:
    - Protects against adversarial instructions / prompt injection patterns.
    - Preserves ambiguities in `uncertainties` without inventing definitive criteria.
    - Preserves non-canonical mentions (perks, compensation) in `unsupportedInformation`.
    - Generates structured candidate preview with compatibility-checked categories and operators.
  - Returns: `{ success: true, data: { candidateRequirements: [{ reqCategory, reqValue, operator, isMandatory, sourceType: "AI_EXTRACTED", humanVerified: false, confidence, reasoning }], uncertainties: [{ text, reason }], unsupportedInformation: string[] } }`
- `POST /api/v1/applications/:id/jd-intelligence/confirm`
  - Headers: `Authorization: Bearer <JWT_TOKEN>`
  - Body: `{ confirmedRequirements: [{ reqCategory, reqValue, operator?, isMandatory?, sourceType?, sourceUrl? }] }`
  - Validates application ownership for authenticated user (rejects cross-user access with 404).
  - Validates category/operator compatibility for every submitted requirement.
  - Persists user-approved / modified requirements with server-controlled `human_verified: true` and `verified_at` timestamp.
  - Inserts requirements and immutable audit logs atomically in a single database transaction.
  - Returns: `{ success: true, data: [{ id, applicationId, userId, reqCategory, reqValue, operator, isMandatory, sourceType, sourceUrl, humanVerified: true, verifiedAt, createdAt }] }`

### 2.6 Skill Gap Analysis
- `GET /api/v1/applications/:id/skill-gap`
  - Requires a Bearer JWT and verifies that the authenticated user owns the application. Missing and other users' applications return `404 NOT_FOUND`; missing or invalid authentication returns `401 UNAUTHORIZED`.
  - Performs a deterministic, read-only comparison of the user's recorded profile skills against only the application's `SKILL` requirements. It uses no LLM or external API.
  - Returns `{ success: true, data: { applicationId, evaluatedAt, sourceType: "SYSTEM_CALCULATED", summary: { totalSkills, matchedCount, partiallyMatchedCount, missingCount, unknownCount }, matched: [], partiallyMatched: [], missing: [], unknown: [] } }`.
  - Each result preserves `requirementId`, `skillName`, `operator`, `isMandatory`, `userEvidence` (`string[] | null`), `status`, `reason`, requirement `sourceType`, and `humanVerified`. Evidence contains only profile skill names that matched; no proficiency or experience is inferred.
  - `EXACT_MATCH` uses trimmed, case-insensitive equality. `CONTAINS` uses escaped token boundaries: Java does not match JavaScript, C does not match CSS or C++, and Python matches Python 3. `IN_SET`, `CONTAINS_ALL`, and `CONTAINS_ANY` accept comma, semicolon, or pipe delimiters. `CONTAINS_ALL` can be partially matched; `CONTAINS_ANY` is matched or missing only.
  - Unverified requirements and unsupported operators are `UNKNOWN`. Verified requirements with no matching skills are `MISSING`. Zero skill requirements return empty arrays and zero summary counts.

### 2.7 Interview Prep & Question Bank (`/preparation`, `/questions`)
- `GET /api/v1/applications/:id/prep`
- `POST /api/v1/applications/:id/prep`
- `GET /api/v1/questions`
- `POST /api/v1/questions`

### 2.8 Interview Rounds (`/interviews`)
- `GET /api/v1/applications/:id/rounds`
- `POST /api/v1/applications/:id/rounds`
- `PUT /api/v1/interviews/:roundId`
  - Updates round state (`PASSED` | `FAILED` | `CANCELLED` | `PENDING`). User controls outcome.

### 2.9 Action Center (`/action-center`)
- `GET /api/v1/action-center/tasks`
  - Generates actionable tasks strictly from real stored deadlines, interview rounds, and preparation items.

### 2.10 Analytics (`/analytics`)
- `GET /api/v1/analytics/summary`
  - Factual personal metrics (total apps, OAs, interviews, offers, rejections).

### Dashboard (implemented MVP endpoint)
- `GET /api/v1/dashboard`
  - Requires a Bearer JWT and returns only the authenticated user's application totals by status, open deadline count, next five pending deadlines, and latest eight audit activity summaries.
  - Activity results intentionally omit audit `old_value` and `new_value` payloads.
  - The response is read-only and tags aggregate results as `SYSTEM_CALCULATED`.

The executable OpenAPI 3.1 contract for the implemented MVP endpoints is maintained in [`openapi.yaml`](openapi.yaml).

### 2.11 Document Management (`/documents`)
- `POST /api/v1/documents/upload`
  - Multipart form upload with file size (10MB limit) & magic byte validation.
- `GET /api/v1/documents`
- `GET /api/v1/documents/:id/download`
  - Validates document ownership and streams file securely.

### 2.12 Immutable Audit Logs (`/audit`)
- `GET /api/v1/audit-logs`
  - Query params: `entityName`, `entityId`
  - Returns historical log of mutations.
