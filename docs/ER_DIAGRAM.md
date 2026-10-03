# Entity-Relationship (ER) Diagram & Database Schema Specification

> **Platform Principle:** Every table enforcing user ownership (`user_id`), data provenance (`source_type`, `human_verified`), and immutable auditability (`audit_logs`).

---

## 1. Core ER Diagram (Mermaid)

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : has
    USERS ||--o{ APPLICATIONS : owns
    USERS ||--o{ DOCUMENTS : uploads
    USERS ||--o{ QUESTION_BANK : creates
    USERS ||--o{ AUDIT_LOGS : triggers
    
    APPLICATIONS ||--o{ DEADLINES : tracks
    APPLICATIONS ||--o{ REQUIREMENTS : specifies
    APPLICATIONS ||--o{ INTERVIEW_ROUNDS : includes
    APPLICATIONS ||--o{ PREPARATION_ITEMS : requires
    APPLICATIONS ||--o{ APPLICATION_DOCUMENTS : attaches
    APPLICATIONS ||--o{ AUDIT_LOGS : modifies

    INTERVIEW_ROUNDS ||--o{ INTERVIEW_QUESTIONS : asks
    QUESTION_BANK ||--o{ INTERVIEW_QUESTIONS : references

    USERS {
        uuid id PK
        string email UK
        string password_hash
        string full_name
        string education_degree
        string education_branch
        integer graduation_year
        float cgpa
        json skills_list
        string resume_url
        string portfolio_url
        datetime created_at
        datetime updated_at
    }

    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        string token_hash UK
        datetime expires_at
        datetime revoked_at
        datetime created_at
    }

    APPLICATIONS {
        uuid id PK
        uuid user_id FK
        string company_name
        string role_title
        string location
        string work_mode "REMOTE | HYBRID | ON_SITE | UNKNOWN"
        string employment_type "FULL_TIME | INTERN | CONTRACT | UNKNOWN"
        string job_url
        string application_url
        string source_type "USER_PROVIDED | SOURCE_PROVIDED | AI_EXTRACTED | UNKNOWN"
        date date_saved
        date date_applied
        date deadline
        string status "SAVED | APPLYING | APPLIED | OA | TECHNICAL_INTERVIEW | HR_INTERVIEW | OFFER | REJECTED | WITHDRAWN | EXPIRED"
        text notes
        string referral_info
        uuid resume_version_id FK
        datetime created_at
        datetime updated_at
    }

    REQUIREMENTS {
        uuid id PK
        uuid application_id FK
        uuid user_id FK
        string req_category "DEGREE | BRANCH | GRAD_YEAR | CGPA | EXPERIENCE | SKILL | WORK_AUTH | OTHER"
        string req_value
        string source_type "USER_PROVIDED | SOURCE_PROVIDED | AI_EXTRACTED | UNKNOWN"
        string source_url
        boolean human_verified
        datetime verified_at
        datetime created_at
    }

    DEADLINES {
        uuid id PK
        uuid application_id FK
        uuid user_id FK
        string deadline_type "APPLICATION | OA | INTERVIEW | DOCUMENT | OFFER | JOINING | OTHER"
        datetime due_at
        string status "PENDING | COMPLETED | OVERDUE | CANCELLED"
        string source_type "USER_PROVIDED | SOURCE_PROVIDED | AI_EXTRACTED | UNKNOWN"
        text description
        datetime created_at
    }

    INTERVIEW_ROUNDS {
        uuid id PK
        uuid application_id FK
        uuid user_id FK
        integer round_number
        string round_name
        string round_type "OA | TECHNICAL | SYSTEM_DESIGN | BEHAVIORAL | HR | OTHER"
        datetime scheduled_at
        integer duration_minutes
        string outcome "PENDING | PASSED | FAILED | CANCELLED | UNKNOWN"
        text notes
        text performance_notes
        text next_steps
        datetime created_at
    }

    QUESTION_BANK {
        uuid id PK
        uuid user_id FK
        text question_text
        string topic
        string difficulty "EASY | MEDIUM | HARD | UNKNOWN"
        string target_company
        string target_role
        string round_type
        string source_type "REPORTED | USER_PROVIDED | SOURCE_PROVIDED | GENERAL | UNKNOWN"
        text sample_solution
        text personal_notes
        datetime created_at
    }

    INTERVIEW_QUESTIONS {
        uuid id PK
        uuid round_id FK
        uuid question_id FK
        text actual_question_text
        text user_answer
        text feedback
        datetime created_at
    }

    PREPARATION_ITEMS {
        uuid id PK
        uuid application_id FK
        uuid user_id FK
        string category "DSA | CS_FUNDAMENTALS | PROGRAMMING | SYSTEM_DESIGN | BEHAVIORAL | PROJECT"
        string topic_name
        string status "NOT_STARTED | LEARNING | PRACTICING | REVIEW | COMPLETED"
        string source_type "REPORTED | USER_PROVIDED | SOURCE_PROVIDED | GENERAL | UNKNOWN"
        datetime created_at
        datetime updated_at
    }

    DOCUMENTS {
        uuid id PK
        uuid user_id FK
        string document_name
        string document_type "RESUME | COVER_LETTER | PORTFOLIO | CERTIFICATE | OTHER"
        string version_tag
        string storage_path
        integer file_size_bytes
        string mime_type
        datetime uploaded_at
    }

    APPLICATION_DOCUMENTS {
        uuid id PK
        uuid application_id FK
        uuid document_id FK
        string attachment_type "SUBMITTED_RESUME | COVER_LETTER | OTHER"
        datetime attached_at
    }

    AUDIT_LOGS {
        uuid id PK
        uuid user_id FK
        string entity_name
        uuid entity_id
        string action "CREATE | UPDATE | DELETE | STATUS_CHANGE"
        json old_value
        json new_value
        string source_type
        datetime created_at
    }
```

---

## 2. Table Schemas & Provenance Enforcement

### 2.1 Standard Provenance Columns
Every table representing external or AI-derived information includes:
- `source_type VARCHAR(32) NOT NULL DEFAULT 'USER_PROVIDED'`
- `source_url TEXT NULL`
- `human_verified BOOLEAN NOT NULL DEFAULT TRUE`
- `verified_at TIMESTAMP NULL`

### 2.2 Standard Audit Columns
- `created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`
- `updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`
