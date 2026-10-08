-- Master Database DDL Schema for Personal Career Management Platform

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    education_degree TEXT NULL,
    education_branch TEXT NULL,
    graduation_year INTEGER NULL,
    cgpa REAL NULL,
    skills_list TEXT DEFAULT '[]', -- JSON Array string
    resume_url TEXT NULL,
    portfolio_url TEXT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT UNIQUE NOT NULL,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    entity_name TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    action TEXT NOT NULL, -- CREATE | UPDATE | DELETE | STATUS_CHANGE
    old_value TEXT NULL, -- JSON string
    new_value TEXT NULL, -- JSON string
    source_type TEXT DEFAULT 'USER_PROVIDED',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS applications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    company_name TEXT NOT NULL,
    role_title TEXT NOT NULL,
    location TEXT NULL,
    work_mode TEXT DEFAULT 'UNKNOWN',
    employment_type TEXT DEFAULT 'UNKNOWN',
    job_url TEXT NULL,
    application_url TEXT NULL,
    source_type TEXT DEFAULT 'USER_PROVIDED',
    date_saved DATE DEFAULT CURRENT_DATE,
    date_applied DATE NULL,
    deadline DATE NULL,
    status TEXT DEFAULT 'SAVED',
    notes TEXT NULL,
    referral_info TEXT NULL,
    resume_version_id TEXT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS requirements (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    req_category TEXT NOT NULL,
    req_value TEXT NOT NULL,
    operator TEXT DEFAULT 'EXACT_MATCH',
    is_mandatory INTEGER DEFAULT 1, -- 0 = False, 1 = True
    source_type TEXT DEFAULT 'USER_PROVIDED',
    source_url TEXT NULL,
    human_verified INTEGER DEFAULT 1, -- 0 = False, 1 = True
    verified_at DATETIME NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS deadlines (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    deadline_type TEXT NOT NULL,
    due_at DATETIME NOT NULL,
    status TEXT DEFAULT 'PENDING',
    source_type TEXT DEFAULT 'USER_PROVIDED',
    description TEXT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS interview_rounds (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    round_number INTEGER NOT NULL,
    round_name TEXT NOT NULL,
    round_type TEXT NOT NULL,
    scheduled_at DATETIME NULL,
    duration_minutes INTEGER NULL,
    outcome TEXT DEFAULT 'PENDING',
    notes TEXT NULL,
    performance_notes TEXT NULL,
    next_steps TEXT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS question_bank (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    question_text TEXT NOT NULL,
    topic TEXT NOT NULL,
    difficulty TEXT DEFAULT 'UNKNOWN',
    target_company TEXT NULL,
    target_role TEXT NULL,
    round_type TEXT NULL,
    source_type TEXT DEFAULT 'USER_PROVIDED',
    sample_solution TEXT NULL,
    personal_notes TEXT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS interview_questions (
    id TEXT PRIMARY KEY,
    round_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    actual_question_text TEXT NOT NULL,
    user_answer TEXT NULL,
    feedback TEXT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (round_id) REFERENCES interview_rounds(id) ON DELETE CASCADE,
    FOREIGN KEY (question_id) REFERENCES question_bank(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS preparation_items (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    category TEXT NOT NULL,
    topic_name TEXT NOT NULL,
    status TEXT DEFAULT 'NOT_STARTED',
    source_type TEXT DEFAULT 'USER_PROVIDED',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    document_name TEXT NOT NULL,
    document_type TEXT NOT NULL,
    version_tag TEXT NULL,
    storage_path TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    mime_type TEXT NOT NULL,
    uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS application_documents (
    id TEXT PRIMARY KEY,
    application_id TEXT NOT NULL,
    document_id TEXT NOT NULL,
    attachment_type TEXT NOT NULL,
    attached_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE,
    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
);
