# Security Model & Production Security Checklist

> **Non-Negotiable Directive:** SECURITY FIRST. Security controls must be implemented from the beginning, enforced at the server side, and validated automatically.

---

## 1. Security Architecture & Controls

### 1.1 Authentication & Password Security
- [x] **Password Hashing:** Passwords stored using `bcrypt` with cost factor 12. Zero plaintext passwords stored anywhere.
- [x] **Token & Session Security:** Access tokens (JWT HS256, 15m lifetime) and Refresh tokens (7d lifetime) backed by `REFRESH_TOKENS` DB table.
- [x] **Refresh Token Revocation:** Logout invalidates refresh token in DB (`revoked_at = NOW()`).
- [x] **Rate Limiting:** Protect login, registration, and sensitive endpoints against brute force attempts (Express Rate Limit: 5 attempts per 15 minutes for auth endpoints).

### 1.2 Authorization & Resource Ownership
- [x] **Strict Server-Side Authorization:** Middleware verifies `resource.userId === authenticatedUser.id` for every query/mutation.
- [x] **No Direct Object Reference Vulnerabilities (IDOR):** Request URL params (`/applications/:id`) validated against SQL parameterized queries filtering by `user_id`.

### 1.3 Injection & Input Sanitization
- [x] **SQL Injection Prevention:** 100% parameterized queries using SQLite prepared statements. Zero string concatenation in queries.
- [x] **XSS Protection:** Input validation via Zod schemas; HTML output encoding on frontend.
- [x] **Security Headers:** Express HTTP security headers via `helmet` (CSP, HSTS, X-Frame-Options, X-Content-Type-Options).

### 1.4 CSRF & CORS
- [x] **CORS Configuration:** Explicit origin whitelist in environment variable `ALLOWED_ORIGINS`. `Access-Control-Allow-Origin` set strictly to trusted domain.
- [x] **CSRF Protection:** SameSite=Strict cookies or Bearer Header token validation.

### 1.5 File Upload Validation
- [x] **File Size Limits:** Max 10MB per document upload.
- [x] **MIME-Type & Magic Byte Validation:** Verify document magic bytes (e.g. `%PDF-` for PDFs, `PK\x03\x04` for DOCX) prior to disk write.
- [x] **Filename Sanitization:** Uploaded files stored with UUID v4 filenames in non-executable storage directories outside web root.
- [x] **Path Traversal Protection:** Sanitize filenames with `path.basename()` and restrict directory traversal (`..` blocking).

### 1.6 Secrets & Audit Integrity
- [x] **Zero Secrets in Source Control:** `.env` added to `.gitignore`. Config loaded via validated runtime schema.
- [x] **Sanitized Logging:** Passwords, tokens, credit card data, and PII excluded from logs.
- [x] **Immutable Audit Trail:** Business mutations + audit log insertions executed within a single atomic database transaction (`BEGIN TRANSACTION` ... `COMMIT` / `ROLLBACK`).
