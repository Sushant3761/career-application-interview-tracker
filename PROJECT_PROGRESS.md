# CareerOS Project Progress

Last verified: 2026-12-04

## Current state

CareerOS has a React/TypeScript MVP client and user-scoped dashboard API alongside authentication, application tracking, deadlines, eligibility, JD intelligence, and skill-gap modules. Work is on the existing `master` worktree. No commit, push, merge, deployment, or history rewrite was performed.

Baseline was `be2a461bd1eed249919211e6ea965bd554efc695`. Existing user changes remain present. The user approved the minimal React/Vite setup and a `package-lock.json` update while preserving its previous contents. `tsconfig.json` and untracked `npm-audit-report.json` remain untouched. No reset, clean, restore, staging, or commit was run. Generated `dist/` output is ignored.

## Completed implementation

- React/Vite UI supports registration/sign-in, session refresh, application search/filter/create/details/status, requirement/deadline entry, profile skills, eligibility and skill-gap checks, and loading/error/empty states.
- Authenticated user-scoped dashboard summarizes application statuses, deadlines, and recent activity. Integration, ownership-isolation, and read-only data-integrity coverage was added.
- Refresh tokens are stored, rotated, replay-rejected, and expired in step with their JWT expiry. Production static serving serves the built frontend.
- OpenAPI 3.1 contract, API/setup documentation, and current folder map are present. CORS example includes the Vite development origin.
- Production requires distinct non-placeholder JWT secrets of at least 64 characters. Unexpected 5xx responses hide internal exception details.

## Fresh verification

- `npm test`: **32 suites passed, 235 tests passed**. An initial sandboxed attempt failed because Jest/Supertest loopback sockets were denied (`EACCES`); rerunning with local test networking permitted passed.
- `npm run build`: backend TypeScript, frontend TypeScript check, and Vite production build passed.
- Browser E2E passed in Edge against an isolated production-mode server: registration, dashboard, application create/list, status transition, skill requirement, profile skill update, eligibility, and skill-gap analysis. Logout/login succeeded after restarting the backend against the same disposable SQLite DB, and the application remained visible. A second account saw zero applications. Browser runtime errors: **0**.
- Native SQLite persistence smoke passed: `sqlite3@5.1.7` on Node.js 26.12.1 / Windows loaded SQLite 3.44.2, wrote to a disposable temporary DB, closed and reopened it, then read the record. No project/user DB was used.
- Fresh `npm audit --json` and `npm audit --omit=dev --json` both completed and reported **7 findings: 2 low, 0 moderate, 4 high, 1 critical**.
- Runtime: Node.js 26.12.1, npm 11.20.0 on Windows. Vite 8.4.1 requires `^20.19.0 || >=22.12.0`, which includes this Node version. WSL2 could not be started (`Wsl/E_ACCESSDENIED`), so the intended Linux environment remains unchecked.
- `git diff --check` passed. No files are staged; no commit, push, deploy, history rewrite, or destructive database operation was performed. The untracked `npm-audit-report.json` was read but not overwritten.

## Dependency security review

An earlier audit had 13 findings (2 low, 2 moderate, 7 high, 2 critical). In-range updates already applied to `body-parser`, `follow-redirects`, `ip-address`, `qs`, and `zod` in the production tree; `cross-spawn` was not in the production tree. This investigation made no package or lockfile change because all seven remaining findings trace to the native SQLite install/build chain and fixes cross major ranges. The full and production-only audits report the same seven findings. Several are npm's aggregation of the same vulnerable leaves, not seven independent CVEs.

| Finding | Installed version / affected range | Path to root | Advisory, reachability, and safe upgrade |
| --- | --- | --- | --- |
| `@tootallnate/once` low | `1.1.2` / `<2.0.1` | `sqlite3@5.1.7 -> node-gyp@8.4.1 -> make-fetch-happen@9.1.0 -> http-proxy-agent@4.0.1 -> once` | [GHSA-vpq2-c234-7xj6](https://github.com/advisories/GHSA-vpq2-c234-7xj6), abort-signal control-flow hang. Build-time only. Patched `2.0.1` or `3.0.1`; agent 4 pins once v1, so upgrade parent chain. |
| `cacache` high | `15.3.0` / audit range `14.0.0-18.0.4` | `sqlite3 -> node-gyp -> make-fetch-happen -> cacache -> tar@6.2.1` | No independent cacache advisory attached; high is inherited from tar extraction issues. Install/build cache path only. Patched tar line is `8.0.2+` (observed latest `8.1.2`), but cacache 15 requires tar `^6`; override would cross major range. |
| `http-proxy-agent` low | `4.0.1` / range exactly `4.0.1` | `sqlite3 -> node-gyp -> make-fetch-happen -> agent -> @tootallnate/once@1.1.2` | Aggregates the once advisory; build download/proxy path only. Latest observed agent `9.1.0` removes this dependency, but make-fetch-happen 9 requires agent 4. Parent upgrade needed. |
| `make-fetch-happen` high | `9.1.0` / `7.1.1-14.0.0` | `sqlite3 -> node-gyp -> make-fetch-happen -> cacache/http-proxy-agent` | Aggregates tar and once leaf issues; node-gyp install/build networking only. Latest observed `16.0.2` is outside the range but node-gyp 8 requires `^9.1.0`; upgrade toolchain as a major group. |
| `node-gyp` high | `8.4.1` / `<=10.3.1` | direct optional install dep of `sqlite3@5.1.7 -> node-gyp -> make-fetch-happen/tar` | Aggregates download/extraction findings; node-gyp is not imported by app request code. Patched versions are `>10.3.1`; observed latest `13.1.0` requires Node `^22.22.2 || ^24.15.0 || >=26.0.0` and uses tar `^7.5.7`. Node 26 fits but this is a major toolchain override, and tar 7 remains affected by current advisories. |
| `sqlite3` high, direct | `5.1.7` / `5.0.0-5.1.7` | root dependency -> node-gyp/tar install deps | Root-level rollup of install/build dependency findings; npm audit lists no separate runtime CVE for sqlite3. npm offers `6.0.1` (major); metadata still declares tar `^7.5.10` and node-gyp 12.x. Since current audit affects tar through `8.0.1`, this major alone does not prove a clean audit. |
| `tar` critical aggregate | `6.2.1` / current aggregate range `<=8.0.1` | `sqlite3 -> node-gyp -> tar`; also `node-gyp -> make-fetch-happen -> cacache -> tar` | Archive traversal/overwrite, parser differential, and DoS; install/build archive parsing only, not app request routes. Critical leaf [GHSA-23hp-3jrh-7fpw](https://github.com/advisories/GHSA-23hp-3jrh-7fpw); newer high finding [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp). Current patched major line `8.0.2+` (observed latest `8.1.2`, Node >=22); sqlite3 5/6 declare tar 6/7 ranges, so tar 8 requires a major override. |

Current npm audit tar leaf advisory IDs: GHSA-34x7-hfp2-rc4v, GHSA-8qq5-rm4j-mr97, GHSA-83g3-92jg-28cx, GHSA-qffp-2rhf-9h96, GHSA-9ppj-qmqm-q256, GHSA-r6q2-hw4h-h46w, GHSA-vmf3-w455-68vh, GHSA-w8wr-v893-vjvp, GHSA-23hp-3jrh-7fpw, GHSA-8x88-c5mf-7j5w, GHSA-gvwx-54wh-qm9j, GHSA-r292-9mhp-454m, GHSA-mhqm-9wj8-w7r4, GHSA-hqgx-p3r3-2cfg, GHSA-gvrf-jx37-rjv5, GHSA-wpwg-r92p-fjjh, GHSA-qv2w-fc3h-pm27, GHSA-mpg7-vg3p-wc3m, GHSA-ffhw-4r4q-5cwv, GHSA-7c32-79xj-j3jp, GHSA-xm6h-2993-3ch9, and GHSA-9hmx-4f52-v64x. GHSA-23hp-3jrh-7fpw specifically affects tar `<=7.5.18` and lists 7.5.19 as its fix; later tar advisories extend the aggregate through 8.0.1, so 8.0.2+ is needed for the current set.

No compatible non-breaking fixes remain. npm proposes sqlite3 6.0.1 as a major update, and its declared tar dependency remains within the current affected range. No `npm audit fix --force`, overrides, new dependencies, manifest/lock changes, or database-driver change was made. Do a new full and production audit after any approved strategy. The pre-existing untracked audit snapshot remains untouched.

## SQLite compatibility and alternatives

All SQLite use is centralized in `backend/database/db.ts`: one `sqlite3.Database` singleton; callback `.exec`, `.all`, `.get`, `.run`, `.close` wrapped as promises; and explicit async `BEGIN`/`COMMIT`/`ROLLBACK` in `runTransaction`. Feature modules use shared `Database.query`, `queryOne`, and `execute` rather than opening connections.

`sqlite3@5.1.7` uses Node-API and loaded under Node 26.12.1 / Windows with SQLite 3.44.2. Its install script tries a prebuilt binary, then falls back to node-gyp. Upstream [node-sqlite3](https://github.com/TryGhost/node-sqlite3) was archived July 1, 2026. Version 6.0.1 requires Node >=20.17 and declares node-gyp 12/tar 7, but is from that archived upstream and alone does not clear current tar advisories.

Assessed `better-sqlite3@13.2.0`: published engine is Node >=22, so the current Node 26 meets it. Its [upstream project](https://github.com/WiseLibs/better-sqlite3) describes a synchronous API, transaction support, and high throughput. This may fit a personal SQLite tracker, but slow synchronous operations block the event loop. The SQLite file format is compatible, so the binding change does not inherently need a data-format migration. Migration effort is moderate: replace the centralized callback-to-Promise adapter and review call sites. Transaction behavior needs care because the current transaction callback is async while better-sqlite3 transactions are synchronous. Before selection, test native installation on target OS/architecture, data preservation using a copied DB, transaction/error semantics, full tests, browser E2E, representative performance, and fresh audits. No installation or migration was done.

## Configuration and deployment review

- Production startup requires distinct, non-placeholder JWT secrets of at least 64 characters. Replace `.env.example` placeholders.
- CORS uses exact comma-separated `ALLOWED_ORIGINS`; configure only deployed frontend origins.
- Persistence survived a production backend restart using a disposable test DB. `DATABASE_URL` is relative to process working directory; production needs a durable volume and backups. Multi-instance and backup/restore behavior are unverified.
- Unexpected 5xx responses use a generic message/code; service unavailable remains distinct.
- Native sqlite3 installation may fall back to node-gyp and warns about its install script in this environment. Validate install/build on target platform.
- HTTPS, production secrets, durable storage, backups, monitoring, and a deployment environment were not configured or tested.

## Remaining work and readiness

- Production readiness is **not established**. Seven production-tree findings remain, including critical tar aggregate. No in-range fix is available; sqlite3 6.0.1 is major and insufficient by itself against current tar advisories. Approve a tested major toolchain/driver approach or explicitly accept remaining install/build risk.
- WSL2/Linux target is unverified (`Wsl/E_ACCESSDENIED`). Configure HTTPS, production CORS, durable SQLite and backups; run deployment smoke checks.
- Browser flows passed, but the repository has no maintained automated browser E2E suite.
- Interview preparation/round tracking, question bank, action center, analytics, document management, notifications, CI/CD, and deployment remain outside the implemented MVP.


## better-sqlite3 migration feasibility assessment (2026-12-04)

### Current database surface

- The only direct sqlite3 import is `backend/database/db.ts`. It owns one lazy singleton connection, enables foreign keys, initializes `schema.sql`, applies two best-effort additive column changes, wraps callback APIs in promises, and exposes `query`, `queryOne`, `execute`, `runTransaction`, and `close`.
- No code uses `sqlite3.verbose()` outside the wrapper, direct prepared statements, or raw connections. Queries are ad hoc SQL with positional `?` placeholders and parameter arrays. The wrapper maps missing `.get()` rows to `null` and exposes `.run()` `changes` and `lastID`; only `changes` is consumed elsewhere (refresh-token revocation). No current code consumes `lastID`.
- Read/write calls are through the wrapper in `backend/services/audit.service.ts` and the service modules `auth`, `users`, `dashboard`, `applications`, `requirements`, `jd-intelligence`, and `deadlines`. The server initializes schema in `backend/server.ts`; it does not currently install graceful shutdown handlers. Errors in callback wrappers reject promises; service controllers forward failures to Express error middleware; bootstrap catches schema startup failures.
- There are 11 async transaction callbacks across six service modules: applications (3), auth (2), requirements (3), users (1), JD intelligence (1), and deadlines (1). Several perform awaited writes, reads, loops, and audit writes while the transaction remains open. There are no SQL `prepare()` calls in the application code; every query goes through the generic wrappers.

### Candidate API, runtime, and native installation

`better-sqlite3@13.2.0` has Node engine `>=22`; current Node `26.12.1` x64 satisfies it. Its v13 line uses Node-API (N-API), and the upstream CI/release metadata includes Node 26 builds. The package publishes prebuild paths for Windows x64/arm64, Linux x64/arm64, and Linux musl x64/arm64. The published metadata has one runtime dependency, `node-addon-api@^8.0.0`; it does not list sqlite3, make-fetch-happen, cacache, http-proxy-agent, or tar as runtime dependencies. It ships native prebuilds for major platforms; a platform without a matching prebuild needs the C++/Python/node-gyp source-build toolchain. No native package was installed here, so Windows and WSL binary loading itself remains untested. Upstream [v13.2.0 release notes](https://github.com/WiseLibs/better-sqlite3/releases) and the [build matrix](https://github.com/WiseLibs/better-sqlite3/blob/master/.github/workflows/build.yml) support the Node/platform assessment; WSL2 remains inaccessible in this environment.

API adapter work would replace the callback form (`db.all(sql, params, cb)`, `db.get`, `db.run`, `db.exec`) with prepared statements (`db.prepare(sql).all/get/run(...params)`) and synchronous `.exec()`/`.close()`. Initialization errors and statement errors would throw synchronously; the existing wrapper could translate them to rejected promises for non-transaction callers. The `.run()` result uses `lastInsertRowid` instead of `lastID`; `changes` remains available. `get()` returns `undefined` for no row, so the wrapper should keep normalizing that to `null`. The current `?` bindings map directly. There are no existing prepared statements to preserve or migrate.

Transactions are the main implementation risk. `better-sqlite3` transaction callbacks must be synchronous, while the current `Database.runTransaction(async () => ...)` callbacks await database operations and asynchronous `AuditService.log` calls. Passing those callbacks directly to better-sqlite3 would be invalid and could commit before async work completes. The safe design needs synchronous transaction-local DB/audit operations with synchronous callbacks, or a carefully specified transaction queue/locking adapter that prevents unrelated requests from entering an open transaction. A simplistic `BEGIN` / `await callback()` / `COMMIT` rewrite is not sufficient. This likely changes the 11 callbacks and audit service, with regression coverage for rollback and concurrent requests.

Synchronous DB calls execute on the Node event loop. CareerOS is a personal tracker with small local queries, so normal operations should be short; large scans, locked storage, or slow disk operations can block all requests. Better-sqlite3's upstream reports high throughput for SQLite workloads, but its benchmark claims are vendor benchmarks, not CareerOS measurements. Preserve bounded queries/index use and measure representative operations. The [upstream README](https://github.com/WiseLibs/better-sqlite3) documents its synchronous API, prepared statements, transactions, and supported prebuilt platforms.

### Isolated dependency audit comparison

A temporary evaluation copy of the full current manifest and lockfile was created under `%TEMP%`; only its copy swapped `sqlite3` for `better-sqlite3@13.2.0` and `@types/sqlite3` for `@types/better-sqlite3@9.6.0`. Resolution used `npm install --package-lock-only --ignore-scripts`; `node_modules` was absent afterward, so no package code or native binding was installed. The candidate runtime tree resolves `better-sqlite3@13.2.0 -> node-addon-api@8.9.2`; the type package resolves `@types/better-sqlite3@9.6.0 -> @types/node`.

Fresh audit comparison:

| Dependency tree | Full audit | Production-only audit |
| --- | --- | --- |
| Current repository (`sqlite3@5.1.7`) | 7: 2 low, 4 high, 1 critical | 7: 2 low, 4 high, 1 critical |
| Temporary full-project candidate lock (`better-sqlite3@13.2.0`) | 0 | 0 |

This indicates the candidate lock removes the current reported advisories without introducing an audited package finding in this resolved tree. It is not an install-time/native-binary verification; rerun both audits after an approved real change and inspect the exact resulting lockfile.

### Data and rollback

Both libraries read/write SQLite databases; no schema/data-format migration is inherently required. Existing CareerOS SQL and schema are conventional SQLite, and `DATABASE_URL`/the database path can remain the same. The bundled SQLite engine version may differ, so test the copied DB and keep SQL/schema compatible with the old runtime during the rollback window.

Proposed safe cutover: stop all writers; create and verify a consistent backup using SQLite's backup mechanism (or a cleanly closed DB copy, preserving WAL sidecars if present); never trial against the live file; run the new driver against a working copy; verify row counts, foreign keys, indexes, auth refresh records, and representative CRUD/transaction behavior; take a fresh pre-cutover backup; then deploy the new binary with the original DB path. Roll back by stopping the new process and restoring the untouched pre-cutover backup with the old application/dependency lock. Preserve the original DB and its backup until the new release is accepted. No existing DB was opened or modified during this assessment.

### Proposed migration scope and validation plan

Likely files to modify:

- `package.json`, `package-lock.json`: replace `sqlite3` with `better-sqlite3@13.2.0`; replace dev type package `@types/sqlite3` with `@types/better-sqlite3@9.6.0`.
- `backend/database/db.ts`: replace binding/import and connection lifecycle; preserve or deliberately revise the wrapper signatures; map result/error semantics; add sync transaction primitives and prevent async transaction callbacks.
- `backend/services/audit.service.ts` plus transaction callers `backend/modules/applications/applications.service.ts`, `auth/auth.service.ts`, `deadlines/deadlines.service.ts`, `jd-intelligence/jd-intelligence.service.ts`, `requirements/requirements.service.ts`, and `users/users.service.ts`: convert all 11 transaction bodies to genuinely synchronous callbacks or use a reviewed serial transaction adapter. Other wrapper consumers, including `backend/modules/dashboard/dashboard.service.ts`, can remain unchanged if the wrapper contract is preserved.
- `backend/server.ts` is an optional lifecycle change if graceful shutdown is added to close the singleton cleanly.
- Add database-wrapper unit coverage for sync exceptions, row/result mapping, connection close/reopen, foreign keys, and transaction rollback/concurrency; keep the existing auth, applications, requirements, deadline, dashboard, JD intelligence, eligibility, skills, isolation, and data-integrity suites. Run full `npm test`, build, browser E2E, restart persistence on a disposable copied DB, and full/production audits.

Estimated complexity: **medium-high**. The direct import is isolated, but transactional async behavior touches six service modules and audit writes. The cleanest migration keeps public async service behavior and adds a carefully tested synchronous transaction boundary. Do not approve based on dependency audit alone; installation, transaction semantics, event-loop behavior, and actual DB compatibility still need verification.

Recommendation: **migrate to better-sqlite3 only after approval and a staged implementation/test plan**. It is the strongest option assessed: maintained upstream, Node 26 support, a small audited production dependency tree, and expected prebuild coverage for Windows x64 and Linux x64. Keep sqlite3 temporarily until transaction refactoring and real native install/testing can be completed safely. Another driver is not indicated by the current assessment, but compare one if synchronous event-loop blocking is unacceptable for the intended deployment.

## Better SQLite migration implementation and verification (2026-12-04)

### Implementation

The approved dependency migration is implemented in this working tree. `package.json` and the existing lockfile now resolve `better-sqlite3@13.2.0` and `@types/better-sqlite3@9.6.0`; `sqlite3` and `@types/sqlite3` are no longer root dependencies. No audit overrides or forced upgrades were used. The worktree's original `package.json`, `package-lock.json`, `tsconfig.json`, audit report, frontend, and other unrelated edits were preserved. A rollback snapshot is present at `.careeros-migration-rollback-20261204`. No files have been staged or committed.

`backend/database/db.ts` now uses synchronous prepared statements and transaction scopes. The existing async-compatible `query`, `queryOne`, `execute`, `initSchema`, and `close` APIs remain available to non-transaction callers. Missing rows normalize to `null`; `.run()` maps `changes` and `lastInsertRowid` to the wrapper's existing `{ changes, lastID }` shape. Transaction-only synchronous methods are gated to an active transaction. `runTransaction` rejects async functions and Promise-like results so Better SQLite cannot commit before asynchronous work completes.

All 11 transaction callbacks across applications, auth, deadlines, JD intelligence, requirements, and users are synchronous. Audit writes inside those transactions use a synchronous audit helper, preserving audit atomicity. Refresh-token verification and hashing remain asynchronous before the transaction; token revocation and insertion of the replacement occur together synchronously, and the conditional revocation prevents two simultaneous refresh requests from both succeeding. Existing rollback tests were updated to intercept the new transaction-local methods.

### Verification results

- **Automated tests:** `npm test` passed: 33 suites, 240 tests. This includes the prior 235 tests and five database wrapper tests covering result/row mapping, commit/rollback, async-callback rejection, deferred work outside a transaction, and foreign keys.
- **Builds:** `npm run build` passed: backend TypeScript build, frontend TypeScript check, and Vite production build.
- **Fresh audits:** `npm audit` and `npm audit --omit=dev` each reported zero vulnerabilities on the migrated lockfile. The seven previously documented findings originated in the sqlite3 install/build chain; this resolved tree removes that chain. Zero findings are an audit result, not a claim that the application is free of all security risk.
- **Windows native binding:** verified on Windows x64, Node.js 26.12.1. `better-sqlite3@13.2.0` loaded its native binding and executed statements; bundled SQLite reports 3.54.1.
- **Disposable database compatibility:** initialized a separate temporary file from `backend/database/schema.sql`; verified 12 tables, 14 indexes, foreign key enforcement/check, inserts, updates, deletes, reads, transaction rollback, refresh-token storage, and close/reopen persistence. The original project database was not opened or modified.
- **Production serving and browser workflow:** built static frontend was served by Express in production mode from a separate temporary database. Edge browser checks passed for registration, login, dashboard, application creation/tracking/status update, eligibility, skill-gap analysis, refresh rotation and rejection of the old token, second-user isolation (zero visible applications), expired signed JWT handling, and returning to sign-in. A server restart retained the user's application and allowed login with the persisted data. No browser page errors were observed in the successful isolation/expiry run.
- **Transaction audit:** source inspection found 11 transaction callbacks and no async callbacks or `await` expressions inside them. All service transaction writes and audit operations use transaction-only synchronous methods.
- **Whitespace:** `git diff --check` passed; Git emitted only its expected LF-to-CRLF working-copy notices.

### Deployment and remaining limitations

Windows x64 / Node 26 native loading is verified. **Linux x64 is not verified:** WSL returned `Wsl/E_ACCESSDENIED`, and Docker Desktop's Linux engine was unavailable. Do not represent Linux native-install compatibility as tested. Before deploying to the intended WSL2/Linux environment, run a clean install/native-load smoke test and the test/build/audit set on that exact target (or an equivalent isolated Linux x64 runner).

The database API is now synchronous internally. That is appropriate for the current small local tracker, but larger queries or slow storage can block the Node event loop; monitor query duration and database size if workload grows. No migration or write was performed against the production/development database. Use a verified backup and rollback plan before any later production cutover.

**Readiness assessment:** implementation and Windows-based regression checks pass. Ready for review and Windows use; Linux production deployment remains conditional on native binding verification in Linux x64. No staging, commit, push, or deployment was performed.

## Transaction context hardening follow-up (2026-12-04)

`Database.runTransaction` now passes a distinct `TransactionContext` to each synchronous callback. The context exposes only `query`, `queryOne`, and `execute`; each call checks its own active flag. The context is invalidated after Better SQLite commits or rolls back. Async-function callbacks are rejected before invocation, Promise-like results are rejected and their eventual rejection is handled, and nested transactions are explicitly rejected because the former `BEGIN TRANSACTION` wrapper did not intentionally support nesting. The former globally accessible transaction-only methods were removed, and `getDb` is now private.

All transaction callers in applications, auth, deadlines, JD intelligence, requirements, and users now use the supplied context. Audit writes receive and use that same context. Password hashing and refresh-token verification remain outside synchronous transaction callbacks. The refresh-token conditional revoke statement is unchanged.

Regression coverage now includes deferred Promise continuation rejection with no persisted write, context invalidation after commit and rollback, Promise and async callback rejection, nested transaction rejection, file-backed close/reopen persistence in a disposable temp directory, query result mapping, simultaneous refresh rotation (one 200 and one 401), refresh insertion rollback, deadline/audit rollback, profile-skill/audit rollback, and the existing application/requirement/JD audit rollback checks.

Verification after this follow-up: `npm test -- --silent` passed with 33 suites and 246 tests; `npm run build` passed for backend and frontend; `git diff --check` passed with only Git's line-ending notices. No changes were staged or committed. Linux x64 native compatibility remains unverified as recorded above.
