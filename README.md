# Automatic Job Application Bot - Phase 1: Job Discovery & Application Queue Engine

## Project Purpose
The **Automatic Job Application Bot** is an automated pipeline designed to systematically discover relevant job and internship opportunities from genuine, verified sources, filter them according to user-defined candidate preferences, remove duplicates, and place eligible listings into a structured application queue.

> [!IMPORTANT]
> **Phase 1 Scope**: Phase 1 handles **discovery, normalization, source verification, deduplication, filtering, eligibility classification, local database storage, and queueing**.
> It **NEVER** automatically submits applications. The status `READY_TO_APPLY` indicates only that a job passed all Phase 1 checks and is waiting in the queue for later application workflows or human confirmation.

---

## Architecture Overview

```
                      [ Approved Source Registry ]
                                   │
                                   ▼
 [ Lever Postings API ] ──► Source Discovery
                                   │
                                   ▼
                           Job Normalization (Normalized Job Schema)
                                   │
                                   ▼
                          Source Verification (Official Domain Check)
                                   │
                                   ▼
                             Deduplication (SHA-256 Fingerprint)
                                   │
                                   ▼
                         Preference Filtering (Role, Location, Batch 2028)
                                   │
                                   ▼
                           Eligibility Engine (ELIGIBLE / INELIGIBLE / NEEDS_REVIEW)
                                   │
                                   ▼
                         Application Queue (SQLite: jobs.db -> application_queue)
```

---

## Folder Structure

```
AUTOMATIC JOB APPLICATION BOT
├── src/
│   ├── config/
│   │   └── index.ts               # Configuration loader & typed interfaces
│   ├── database/
│   │   ├── db.ts                  # SQLite database wrapper & schema builder
│   │   └── repository.ts          # Data Access Object for jobs, sources, queue
│   ├── models/
│   │   ├── job.ts                 # Normalized Job model & status enums
│   │   └── source.ts              # Source model & verification status enum
│   ├── services/
│   │   ├── normalization.ts       # Raw source data to normalized Job converter
│   │   ├── verification.ts        # Source domain & job listing verifier
│   │   ├── deduplication.ts      # Deterministic fingerprint & duplicate detector
│   │   ├── filtering.ts          # Preference & eligibility filter engine
│   │   └── queue.ts              # Queue manager for READY_TO_APPLY jobs
│   ├── sources/
│   │   ├── base.ts                # BaseJobSource abstract class
│   │   ├── lever.ts               # Lever Public Postings API adapter
│   │   └── registry.ts            # Approved sources allowlist manager
│   ├── utils/
│   │   └── logger.ts              # Structured logging with credential redaction
│   ├── mock-server/
│   │   └── server.ts              # Offline mock server for Lever API
│   └── index.ts                   # CLI entry point & summary reporter
├── tests/
│   ├── fixtures/
│   │   └── lever_postings.json    # Sample offline Lever API payload
│   ├── integration/
│   │   └── lever.test.ts          # Integration test with mocked endpoints
│   └── unit/
│       ├── verification.test.ts   # Source verification unit tests
│       ├── normalization.test.ts  # Job normalization unit tests
│       ├── fingerprint.test.ts    # Fingerprint deduplication unit tests
│       ├── filtering.test.ts      # Role, batch 2028, location filter tests
│       └── queue.test.ts          # Queue database insertion unit tests
├── config.json                    # User preferences & source allowlist configuration
├── .env.example                   # Environment variable template
├── jest.config.js                 # Jest TypeScript test runner configuration
├── package.json                   # Project dependencies and scripts
├── tsconfig.json                  # TypeScript compiler settings
└── README.md                      # Comprehensive project documentation
```

---

## Source Verification Model

To protect against untrusted job aggregators or scraped copies, every source must be registered in the **Source Registry Allowlist** (`config.json`).

* **`source_verified`**: Validates that the job originated directly from an approved official source domain (e.g. `lever.co`). Unverified sources receive the status `NEEDS_MANUAL_VERIFICATION` and are barred from the eligible queue.
* **`job_verified`**: Validates data integrity (presence of non-empty title, company, source job ID, and application URL).

---

## User Preference Filtering Rules

Job listings are matched against user preferences configured in `config.json`:

1. **Target Roles**: `Software Engineer Intern`, `SDE Intern`, `Backend Developer Intern`, `Full-Stack Developer Intern`, `AI/ML Intern`, etc.
2. **Graduation Batch**: Target batch `2028`. If batch information is not explicitly mentioned in the listing description, the job is assigned `NEEDS_REVIEW` (it is not silently rejected).
3. **Location**: `India` or `Remote` (with remote India acceptance).
4. **Employment Type**: `Internship`.
5. **Compensation**: Paid internships preferred. If compensation is unstated, `compensation_status = UNKNOWN` → `NEEDS_REVIEW`.

---

## Database Schema (`jobs.db`)

* **`sources`**: Tracks approved sources, official domains, enablement status, and verification status.
* **`jobs`**: Stores normalized job records with fingerprints, timestamps, status flags, and rejection/review reasons.
* **`application_queue`**: Stores eligible jobs (`READY_TO_APPLY`) waiting for subsequent application workflows or human approval.

---

## Installation & Setup

1. **Install Node.js** (v18+ recommended).
2. **Install Dependencies**:
   ```bash
   npm install
   ```
3. **Configure Environment Variables**:
   Copy `.env.example` to `.env` and fill in candidate details:
   ```bash
   cp .env.example .env
   ```

---

## How to Run Phase 1

To execute the complete Phase 1 discovery and queueing pipeline:

```bash
npm start
```

Or directly via `ts-node`:

```bash
npx ts-node src/index.ts
```

### Example Summary Output:

```
========================================
JOB DISCOVERY SUMMARY
========================================
Sources checked:        1
Jobs discovered:        15
Jobs normalized:        15
Source verified:        15
Duplicates:             0
Ineligible:             6
Needs review:           5
Ready to apply:         4
Failures:               0
========================================
```

---

## Running Tests

To run all unit and integration tests:

```bash
npm test
```

---

## Current Limitations & Phase 2 Placeholder

* **Current Adapters**: Phase 1 implements the Lever Public Postings API adapter (`LeverJobSource`). Adapters for Greenhouse, Workday, and custom career portals can be added by extending `BaseJobSource`.
* **Phase 2 Placeholder**: Automatic form filling, browser automation via Playwright, candidate application submission, and status tracking are deferred to Phase 2.
