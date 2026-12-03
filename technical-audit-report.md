# TeamFlow — Comprehensive Production-Readiness Technical Audit Report

> **Audit Scope & Methodology**: This audit is based on direct inspection of the TeamFlow repository (`app/`, `components/`, `db/`, `lib/`, `proxy.ts`, `next.config.ts`, `package.json`, `eslint.config.mjs`, and `docker-compose.yml`). **No source files were modified during this audit.** All findings distinguish confirmed bugs/vulnerabilities in the current code from future scalability risks and architectural improvements.

---

## A. Existing Architecture

TeamFlow is a Next.js 16.4.6 (`App Router`, React 19.3, Tailwind CSS v4) full-stack monolith backed by PostgreSQL 16 (`docker-compose.yml` on port `5433`).

### Runtime Request & Data Flow
1. **Routing & Edge/Proxy Gate ([proxy.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/proxy.ts))**:
   - Checks only for the presence of the `teamflow_session` cookie on `/dashboard`, `/teams`, `/projects`, `/tasks`, `/import`, `/reports`, `/notifications`, and `/settings`.
2. **Frontend Shell (`app/(app)/layout.tsx`, [components/AuthProvider.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/components/AuthProvider.tsx), [components/AppShell.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/components/AppShell.tsx))**:
   - All authenticated pages (`dashboard`, `teams`, `projects`, `tasks`, `import`, `reports`, `notifications`, `settings`) are `"use client"` components wrapped in `<Suspense>` inside `app/(app)/layout.tsx`.
   - `AuthProvider` blocks shell rendering until `GET /api/auth/me` completes, then each page independently fetches its data from `/api/*` with `cache: "no-store"`.
3. **Backend API Layer (`app/api/**`)**:
   - 25+ Next.js Route Handlers validate session cookies via `getSessionUser()` ([lib/auth.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/auth.ts)), check RBAC/resource scoping via [lib/rbac.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/rbac.ts) and [lib/access.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/access.ts), and execute parameterized SQL directly inside route handlers.
4. **Database & Custom Wire-Protocol Layer ([db/pg-client.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/pg-client.ts), [db/index.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/index.ts), [db/schema.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/schema.ts))**:
   - Instead of `pg` + `drizzle-orm`, the app currently uses a custom TCP PostgreSQL client (`PgConnection` + `PgPool`, `max = 12`) built over `node:net`, `pg-protocol`, and `pg-types`.
   - `ensureSchema()` runs full DDL (`CREATE TYPE`, `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, and 32 `role_permissions` upserts) lazily on the first database query in a Node process.
5. **Utilities & Processing (`lib/`)**:
   - Custom `scrypt` password hashing and HS256 JWT signing ([lib/auth.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/auth.ts)), pure-TS CSV parser/serializer ([lib/csv.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/csv.ts)), pure-TS PDF 1.4 generator ([lib/pdf.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/pdf.ts)), analytics aggregator ([lib/analytics.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/analytics.ts)), and synchronous due-date reminder generator ([lib/reminders.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/reminders.ts)).
   - **No email transport**, **no Redis/BullMQ queue**, **no Worker Threads**, and **no external background workers** currently exist.

---

## B. Problems Identified (Confirmed Bugs, Structural Flaws & Risks)

| # | Category | File & Symbol | Confirmed Issue & Impact |
| --- | --- | --- | --- |
| 1 | **Security (P0)** | [app/api/auth/register/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/auth/register/route.ts#L15-L57) (`registerSchema`, `POST`) | **Self-assigned Admin privilege escalation**: Public registration accepts `role: z.enum(["ADMIN", "MANAGER", "MEMBER"])`. Any anonymous user can register directly as `ADMIN` and gain full system access. Additionally, the `count(*) === 0` first-user check is vulnerable to a race condition without a lock/unique admin bootstrap guard. |
| 2 | **Security (P0)** | [lib/auth.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/auth.ts#L8-L13) (`getSecret`) | **Hardcoded fallback JWT secret**: Falls back to `"teamflow-super-secret-dev-key-change-in-production-2026"` if `JWT_SECRET` is missing, allowing JWT forgery in misconfigured deployments. |
| 3 | **Security (P0)** | [app/api/users/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/users/route.ts#L5-L18), [app/api/projects/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/projects/route.ts#L137-L185), [app/api/projects/[id]/members/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/projects/%5Bid%5D/members/route.ts#L45-L57), [app/api/tasks/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/route.ts#L189-L192) | **Cross-team user enumeration & membership boundary bypass**: `GET /api/users` leaks all users' emails/roles/titles to any authenticated `MEMBER`. Project creation/member addition and task assignment do not verify that the target user belongs to the parent `team_id` / `project_id`, allowing cross-team data exposure and assignment to non-members. |
| 4 | **Reliability (P0)** | [db/pg-client.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/pg-client.ts#L88-L95) & [L255-L336](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/pg-client.ts#L255-L336) (`PgConnection`) | **Hanging Promises on DB socket drop**: `socket.on("error")` and `socket.on("close")` set `this.closed = true` without rejecting active callbacks in `onMessageQueue`. In-flight API requests hang indefinitely if PostgreSQL restarts or drops a TCP socket. |
| 5 | **Reliability (P0)** | [db/pg-client.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/pg-client.ts#L382-L404) (`PgPool.acquire`, `release`) | **Unbounded waiter queue & swallowed reconnect errors**: `acquire()` has no timeout or max queue size; `release()` runs `this.acquire().then(next).catch(() => {})`, silently swallowing errors so waiting callers hang forever. No TLS/SSL support (`net.createConnection` only), blocking managed Postgres deployments. |
| 6 | **Correctness (P0)** | `app/api/**/[id]/route.ts`, [app/api/tasks/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/route.ts#L49-L51), [app/api/projects/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/projects/route.ts#L42-L45) | **Unhandled invalid UUIDs (500 errors) & missing `try/catch`**: Dynamic `[id]` params and `projectId`/`teamId` query filters are not validated as UUIDs before querying PostgreSQL, causing unhandled `22P02` errors and 500 responses. Several route handlers lack top-level `try/catch` for malformed JSON bodies or DB errors. |
| 7 | **Dependencies (P0)** | [package.json](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/package.json#L11-L32) | **Phantom dependency (`zod`) & unused dev packages**: `zod` is imported across API routes without being listed in `dependencies` (only present transitively via `drizzle-kit`). Conversely, `drizzle-kit`, `@types/pg`, `@types/bcryptjs`, and `@types/papaparse` are listed despite unused runtime libraries. |
| 8 | **Performance (P1)** | [db/pg-client.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/pg-client.ts#L195-L201) (`authenticate`) | **Event loop blocking on DB connect**: Uses synchronous `crypto.pbkdf2Sync` during SCRAM-SHA-256 authentication, stalling the Node event loop during connection bursts. |
| 9 | **Performance (P1)** | [app/api/dashboard/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/dashboard/route.ts#L14), [app/api/notifications/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/notifications/route.ts#L11), [lib/reminders.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/reminders.ts#L22-L59) | **Write-on-read & sequential N+1 inserts**: Every `GET /api/dashboard` and `GET /api/notifications` runs `syncTaskRemindersForUser`, scanning open tasks and firing sequential `INSERT` queries inside a `for` loop. |
| 10 | **Performance (P1)** | [app/api/tasks/import/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/import/route.ts#L58-L73) & [L224-L270](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/import/route.ts#L224-L270) | **Unbounded upload & synchronous row-by-row DB inserts**: Reads entire CSV into memory (`file.text()`) without size/row limits and runs up to `3 * N` sequential queries inside one long-running transaction. |
| 11 | **Frontend (P1)** | [app/(app)/tasks/page.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/(app)/tasks/page.tsx#L147-L169), [components/AuthProvider.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/components/AuthProvider.tsx), [app/(app)/dashboard/page.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/(app)/dashboard/page.tsx#L67) | **Client-only waterfall, duplicate `/api/auth/me` calls & un-debounced search**: All app pages are Client Components waiting for `/api/auth/me` before starting data fetches. Dashboard and Notifications call `refreshAuth()` after load, triggering duplicate `/api/auth/me` requests. Task search triggers an API request on every keystroke with no debounce or `AbortController`. |
| 12 | **Architecture (P1)** | [db/index.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/index.ts#L18-L28), `app/api/**` | **No service/repository layer & runtime DDL**: SQL queries, RBAC rules, validation, and notification side effects are embedded directly in Route Handlers with duplicated auth boilerplate and no versioned migration pipeline. |
| 13 | **Security (P1)** | [lib/csv.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/csv.ts#L65-L71), [app/api/profile/password/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/profile/password/route.ts) | **CSV formula injection & non-revoked JWTs**: `escapeCsvCell` does not prefix leading `=`, `+`, `-`, `@` characters. Changing password or logging out does not revoke existing JWTs elsewhere. |
| 14 | **Build/Config (P2)** | [next.config.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/next.config.ts#L8-L47), [package.json](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/package.json#L5-L10) | **Webpack CSS workaround & unused Cache Components**: `cacheComponents: true` and `partialPrefetching: true` are enabled, yet pages do client-only fetching (`no-store`). Custom Webpack `oneOf` mutation wraps `@tailwindcss/turbopack` because `@tailwindcss/postcss` is missing. |

---

## C. Frontend Architecture & Next.js Optimization

### 1. Server vs. Client Components & Page-by-Page Strategy
Currently **100% of `app/(app)/*` pages** are Client Components fetching data after hydration (`AuthProvider` → `/api/auth/me` → page `fetch`). This creates an authentication waterfall, spinner flash, and unnecessary client JavaScript.

| Route | Recommended Rendering & Data Strategy | Why |
| --- | --- | --- |
| `/` ([app/page.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/page.tsx)) | **Static Server Component** (keep) | Marketing/entry page with zero runtime data; prerendered at build time. |
| `/login`, `/register` | **Server page wrapper + Client form component** | Keep interactive form state client-side; render shell statically. |
| `app/(app)/layout.tsx` | **Server Component Layout + `<Suspense>` user loader → pass `initialUser` to Client `AppShell`** | Eliminates the blocking `"Loading TeamFlow workspace..."` screen and removes the mandatory client `GET /api/auth/me` roundtrip on every hard load. |
| `/dashboard` | **Server Component + `<Suspense>` streaming** | Read-only KPIs, recent projects, and recent tasks load directly via server data functions in parallel with layout auth, eliminating 2–3 client waterfalls. |
| `/teams`, `/teams/[id]` | **Server Component for initial list/detail + small Client islands** (`CreateTeamModal`, `InviteMemberForm`, `InvitationRespondButtons`) | Initial data renders on the server; mutations call Server Actions or API routes followed by `router.refresh()`. |
| `/projects`, `/projects/[id]` | **Server Component for initial data + Client modals/filters** | Avoids loading skeletons on navigation while keeping member/project edit modals interactive. |
| `/tasks` | **Server Component initial fetch (from `searchParams`) + Client `TasksBoard` island** | Kanban/Table switching, live search (debounced 300ms + `AbortController`), and optimistic status drag/select require client interactivity, while initial tasks arrive with HTML. |
| `/tasks/[id]` | **Server Component initial fetch + Client `TaskEditForm` & `TaskCommentsPanel`** | Task metadata, comments, and activity history stream immediately; comment posting & edits stay interactive. |
| `/import` | **Server Component shell (project dropdown + import history) + Client `CsvImporter` island** | File picker, client preview, and upload progress require client state; history loads server-side. |
| `/reports` | **Server Component initial analytics + Client filter/export toolbar** | Heavy analytics query executes once on the server; project filter updates query params or fetches filtered data. |
| `/notifications` | **Server Component initial list + Client `NotificationCenter` island** | Allows instant render while keeping mark-read/delete optimistic. |
| `/settings` | **Server Component (`role_permissions` + user list for Admin) + Client forms** | Static/semi-static permissions table doesn't need client fetching on every visit. |

### 2. Additional Frontend Optimizations
- **Eliminate Duplicate `GET /api/auth/me` Calls**: Remove `refreshAuth()` inside [dashboard/page.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/(app)/dashboard/page.tsx#L67) and [notifications/page.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/(app)/notifications/page.tsx#L44) (or update counts directly from a shared state/header endpoint).
- **Debounce & Cancel Task Searches**: In [app/(app)/tasks/page.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/(app)/tasks/page.tsx#L147-L169), debounce `search` by 250–300ms and pass an `AbortController` signal to `fetch` so out-of-order responses cannot overwrite newer filter results.
- **Error Boundaries**: Add `app/(app)/error.tsx` and `app/global-error.tsx` to catch unexpected rendering errors gracefully instead of crashing the React tree.
- **Component Decomposition**: Extract large monolithic pages (`tasks/page.tsx` at 633 lines, `projects/[id]/page.tsx`, `reports/page.tsx`) into focused subcomponents (`TaskTableView`, `TaskKanbanBoard`, `CreateTaskModal`, `ProjectMembersPanel`, `AnalyticsCharts`).
- **Tailwind Toolchain Cleanup**: Install `@tailwindcss/postcss` and add `postcss.config.mjs` (or resolve the Windows Turbopack root/IPC issue) so Next.js does not rely on the custom Webpack `oneOf` loader injection in [next.config.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/next.config.ts#L19-L47).
- **Server Actions vs Route Handlers**: Keep REST `/api/*` Route Handlers for file uploads (`/api/tasks/import`), binary downloads (`/api/reports/export`), and external/mobile API compatibility; optionally use Server Actions only for simple internal form mutations with `revalidateTag`.

---

## D. Backend Architecture Review

### 1. Structural Gaps in `app/api/**`
- **No Service / Repository Separation**: Every Route Handler directly mixes cookie auth, RBAC checks, Zod validation, raw SQL strings, transaction blocks, activity logging, and notification inserts. For example, [app/api/tasks/[id]/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/%5Bid%5D/route.ts) is 307 lines long.
- **Inconsistent Error Handling**: Only `register`, `login`, `profile`, and `profile/password` wrap `req.json()` and DB calls in `try/catch`. Routes like `POST /api/teams`, `POST /api/projects`, `POST /api/tasks`, and `PATCH /api/tasks/[id]` will emit unhandled rejections on malformed JSON (`SyntaxError`), DB constraint failures (`23505`, `23503`), or invalid UUID syntax (`22P02`).
- **Routes Doing Too Much Synchronously**:
  1. `GET /api/dashboard` & `GET /api/notifications`: Execute `syncTaskRemindersForUser` (DB reads + looped DB writes) on the critical read path.
  2. `POST /api/tasks/import`: Parses CSV, validates, runs `N` sequential inserts + `N` activity inserts + up to `N` notification inserts inside one transaction.
  3. `GET /api/reports/export`: Runs 4 aggregation queries, inserts an audit record, and synchronously constructs CSV/PDF buffers on the request thread.
- **Inconsistent Pagination & Response Shapes**: List endpoints (`GET /api/tasks`, `GET /api/projects`, `GET /api/teams`, `GET /api/users`) return unbounded arrays without `page`/`limit`/`nextCursor` metadata.

### 2. Recommended Backend Reorganization (Within Next.js)
Organize `lib/` into a clean 3-layer modular structure without adding Express/NestJS:
- `lib/http/api-handler.ts`: Centralized wrapper `withApiHandler(handler)` that catches `ZodError`, `AppError` (`NotFoundError`, `ForbiddenError`, `ConflictError`, `ValidationError`), malformed JSON, and PostgreSQL error codes (`22P02` → `400`, `23505` → `409`, `23503` → `400`), attaches `x-request-id`, and logs structured errors.
- `lib/repositories/*.ts`: Pure data-access functions (`userRepo`, `teamRepo`, `projectRepo`, `taskRepo`, `notificationRepo`, `reportRepo`) using parameterized queries with pagination.
- `lib/services/*.ts`: Domain logic, RBAC enforcement, cross-entity invariants (e.g., ensuring project members belong to the team), transaction boundaries, and queue job enqueuing.
- **Idempotency Keys**: Support optional `Idempotency-Key` headers (stored in Redis with 24h TTL or a `idempotency_keys` table) on `POST /api/tasks/import`, `POST /api/projects`, and `POST /api/teams` to prevent duplicate creations on client retries.

---

## E. Database Architecture & Optimization

### 1. Driver & Connection Pool Audit ([db/pg-client.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/pg-client.ts), [db/index.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/index.ts))
- **Replace Custom TCP Client with `pg` (or `postgres` / `drizzle-orm` + `pg`)**:
  - `db/pg-client.ts` lacks TLS/SSL, statement timeouts, acquire timeouts, idle connection reaper, `connect_timeout`, prepared statement caching, `NODE_ENV === "production"` pool singleton guard (notice `db/index.ts` lines 14–16 only saves `globalForDb.teamflowPool` when `NODE_ENV !== "production"`), and hangs promises on socket errors.
  - Use official `pg` (`Pool` with `max`, `idleTimeoutMillis: 30000`, `connectionTimeoutMillis: 5000`, `statement_timeout: 10000`, `ssl` config) behind `PgBouncer` (transaction pooling) if scaling horizontally across multiple Next.js instances/workers.
- **Remove Runtime DDL (`ensureSchema()`)**: Move schema creation out of `db/index.ts` into versioned SQL/Drizzle migrations run in CI/CD or a pre-start container step (`db:migrate`).

### 2. Schema, Relationships & Integrity Gaps ([db/schema.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/schema.ts))
- **Unenforced Team-Project Member Constraint**: `project_members` allows adding any `user_id` even if they are not in `team_members` for `projects.team_id`. Enforce this in the service layer (and optionally via a composite FK `(team_id, user_id)` if `team_id` is included in `project_members`).
- **Missing Unique Pending Invitation Constraint**: `team_invitations` has no partial unique index preventing concurrent duplicate `PENDING` invitations for the same `(team_id, invitee_id)`.
- **`generated_reports` & `csv_import_records` Growth**: Storing unbounded `imported_tasks_json` arrays inline in `csv_import_records` bloats table pages once imports reach thousands of rows; cap stored preview rows or store S3/disk references for large payloads.
- **Unrestricted `ON DELETE RESTRICT` on `projects.manager_id`, `tasks.created_by_id`, `tasks.updated_by_id`**: Prevents deleting/anonymizing inactive user accounts cleanly without reassigning ownership. Consider `soft delete` (`deleted_at`, `is_active`) on `users`.
- **Missing `email_verified` / `token_version` / `last_login_at` columns** on `users` for production auth hygiene.

### 3. Query Bottlenecks & N+1 Patterns
1. **Two-Hop `getAccessibleProjectIds(user)` + `ANY($1::uuid[])`** ([lib/access.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/access.ts#L26-L40)): Every dashboard, project list, task list, and report request runs a `SELECT DISTINCT p.id` first, ships all project UUIDs back to Node, then sends them back in `ANY($1::uuid[])`. A single `EXISTS` / CTE subquery inside the main SQL query eliminates an entire DB roundtrip and avoids massive array parameters.
2. **Correlated Subquery in `GET /api/tasks`** ([app/api/tasks/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/route.ts#L115)): `(SELECT count(*)::int FROM task_comments tc WHERE tc.task_id = t.id)` executes per returned task row across unbounded results. Combine with `LIMIT/OFFSET` (or keyset pagination) and a `LEFT JOIN` aggregated subquery or denormalized `comment_count` column.
3. **Unbounded `tasks`, `projects`, `teams`, `notifications`, `overdueAndPending` Queries**: None of the list endpoints enforce pagination (`LIMIT 50` / cursor pagination). At 100k tasks, `GET /api/tasks` serializes megabytes of JSON per request.
4. **Full-Table `ILIKE` Search** ([app/api/tasks/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/route.ts#L67-L68)): `t.title ILIKE '%...%' OR t.description ILIKE '%...%'` forces sequential scans.
5. **Sequential `INSERT` Loop in `POST /api/tasks/import`** ([app/api/tasks/import/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/import/route.ts#L225-L270)): Replace row-by-row `INSERT`s with batched multi-row `INSERT ... VALUES ... RETURNING id` or `UNNEST(...)` (chunks of 500 rows) to reduce roundtrips by ~500x.

### 4. Recommended Indexes (With Query Justification)

| Table | Recommended Index | Expected Query Pattern & Reason |
| --- | --- | --- |
| `tasks` | `CREATE INDEX idx_tasks_project_status_updated ON tasks (project_id, status, updated_at DESC)` | Powers `GET /api/tasks` filtered by `project_id` + `status` sorted by `updated_at DESC`, and `GET /api/dashboard` recent tasks. |
| `tasks` | `CREATE INDEX idx_tasks_open_due_date ON tasks (due_date) WHERE status <> 'COMPLETED' AND due_date IS NOT NULL` | Partial index specifically accelerating overdue/due-soon filters, dashboard overdue counts, and scheduled reminder sweeps (`WHERE status <> 'COMPLETED' AND due_date < NOW()`). |
| `tasks` | `CREATE INDEX idx_tasks_assignee_status ON tasks (assignee_id, status, due_date)` | Optimizes "Assigned to Me" (`WHERE assignee_id = $1`), member workload aggregation, and `syncTaskRemindersForUser`. |
| `tasks` | `CREATE EXTENSION IF NOT EXISTS pg_trgm; CREATE INDEX idx_tasks_search_trgm ON tasks USING GIN ((title || ' ' || description) gin_trgm_ops)` | Accelerates substring `ILIKE '%term%'` search without sequential scans on large task tables. |
| `notifications` | `CREATE INDEX idx_notifications_user_created ON notifications (user_id, created_at DESC)` | Covers `GET /api/notifications` (`WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`) without an in-memory sort. |
| `team_invitations` | `CREATE UNIQUE INDEX uq_pending_team_invite ON team_invitations (team_id, invitee_id) WHERE status = 'PENDING'` | Enforces idempotency against race-condition duplicate invitations at the DB level. |
| `task_comments` | `CREATE INDEX idx_task_comments_task_created ON task_comments (task_id, created_at ASC)` | Replaces `idx_task_comments_task(task_id)` to support ordered comment fetching without sorting. |
| `task_activities` | `CREATE INDEX idx_task_activities_task_created ON task_activities (task_id, created_at DESC)` | Replaces `idx_task_activities_task(task_id)` to satisfy `ORDER BY created_at DESC` directly from the index. |
| `projects` | `CREATE INDEX idx_projects_created_at ON projects (created_at DESC)` | Speeds up `ORDER BY p.created_at DESC LIMIT 5` for Admin dashboard and project listings. |

---

## F. Queue Architecture & Background Processing (BullMQ + Redis)

BullMQ + Redis **is justified** for external email delivery (not yet implemented), large CSV imports, heavy PDF/analytics generation, and scheduled reminder/cleanup jobs—where network I/O, retries, rate limits, or long execution time would degrade HTTP latency or lose work on server restart. Simple fast DB writes (creating a single task, posting a comment, updating status, creating a single team/project) **should remain synchronous** inside API requests.

| Operation | 1. Current Implementation | 2. Why Problematic | 3. Queue Needed? | 4. Queue Name | 5. Job Payload | 6. Worker Responsibilities | 7. Retry Strategy | 8. Failure Handling | 9. Job Status Tracking | 10. Expected Benefit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Task Assigned / Comment / Invite Emails** | Only in-app DB `notifications` are inserted synchronously; no email delivery exists. | SMTP/Resend/SES calls take 200–2000ms and fail transiently; doing them inline slows task/comment APIs and risks partial failures. | **Yes** | `notifications-email` | `{ notificationId, userId, type, templateData }` | Load user email preferences, render HTML email, send via SMTP/provider SDK, mark delivery timestamp. | 5 attempts, exponential backoff (`5s`, `15s`, `45s`, `2m`, `5m`). | Dead-letter queue (`notifications-email-dlq`), structured alert after max retries; in-app notification stays intact. | Optional `email_status` (`PENDING`, `SENT`, `FAILED`) on `notifications` + BullMQ job ID. | Sub-50ms API responses for task updates/comments; reliable email delivery with automatic retries. |
| **Due-Date & Overdue Reminder Dispatch** | `syncTaskRemindersForUser` runs synchronously on `GET /api/dashboard` and `GET /api/notifications`. | Write-on-read adds latency to every dashboard load; users who don't open the app never receive email reminders. | **Yes** (Scheduled Repeatable Job + Worker) | `scheduled-reminders` | `{ windowStartIso, windowEndIso, batchCursor? }` | Runs every 15–60 min via BullMQ Job Scheduler: scans `idx_tasks_open_due_date`, batch-inserts `DUE_SOON`/`TASK_OVERDUE` notifications (`ON CONFLICT DO NOTHING`), enqueues emails to `notifications-email`. | 3 attempts, exponential backoff (`10s`, `30s`, `90s`). | Log failed batch IDs, alert on missed schedule SLA; `reminder_key` ensures idempotent re-runs. | BullMQ repeatable job metrics + `last_run` audit log. | Removes writes from read APIs; proactive reminders even when users are offline. |
| **Bulk CSV Task Import** | `POST /api/tasks/import` parses and inserts all rows synchronously in one transaction. | Large CSVs (>1,000 rows) exceed API timeouts, consume high memory, and hold DB locks across the entire request. | **Yes** (for files > 200 rows or > 100 KB; keep small CSVs sync) | `csv-imports` | `{ importRecordId, projectId, uploadedById, storageKey, fileName }` | Stream CSV from object storage/temp file, validate in chunks, batch-insert 500 tasks per transaction, log activities, enqueue assignment notifications. | 3 attempts, exponential backoff (`10s`, `30s`, `2m`); idempotent via `importRecordId` check. | Mark `csv_import_records.status = 'FAILED'`, store failure reason in `errors_json`, notify uploader. | Update `csv_import_records` (`QUEUED`, `PROCESSING`, `COMPLETED`, `PARTIAL`, `FAILED`, `processed_rows`); UI polls `/api/tasks/import/[id]` or receives SSE. | Prevents request timeouts and DB lock spikes; supports 10k–100k row imports safely. |
| **Heavy Report Generation (PDF / Large CSV)** | `GET /api/reports/export` queries all analytics and builds PDF/CSV inline in the HTTP request. | On large datasets (50k+ tasks), multi-table aggregations + PDF construction can take seconds and cause timeouts/memory spikes. | **Yes** (for async export/scheduled reports; fast cached JSON dashboard stays sync) | `reports-export` | `{ reportId, requestedById, reportType, format, filters }` | Run analytics queries (preferring read replica/summary), generate PDF/CSV (offloading CPU work if large), upload artifact to S3/disk, notify user with download link. | 3 attempts, exponential backoff (`10s`, `30s`, `60s`). | Update `generated_reports.status = 'FAILED'` + `error_message`; notify user. | `generated_reports` (`PENDING`, `PROCESSING`, `READY`, `FAILED`, `file_url`); UI downloads when `READY`. | Protects Next.js web workers from memory exhaustion and gateway 504 timeouts. |
| **Daily/Weekly Digest & Cleanup Tasks** | Not implemented. | Read/write tables (`notifications`, `csv_import_records`, `generated_reports`, expired `idempotency_keys`) grow indefinitely without retention cleanup. | **Yes** (Scheduled Cron Job) | `maintenance-jobs` | `{ task: 'prune-old-notifications' \| 'prune-expired-exports' \| 'weekly-digest' }` | Run nightly via BullMQ Job Scheduler: prune read notifications >90 days, delete expired report files, dispatch digest jobs. | 2 attempts, backoff `1m`. | Alert ops if cleanup fails >2 consecutive nights. | BullMQ scheduler logs & metrics. | Keeps PostgreSQL indexes lean and prevents unbounded storage growth. |
| **Single Task / Comment / Project CRUD** | Direct synchronous PostgreSQL queries inside Route Handlers. | Fast (<20ms) and users expect immediate read-after-write consistency. | **No** | N/A | N/A | N/A | N/A | N/A | Standard HTTP `200`/`201` response. | Avoids unnecessary complexity and eventual-consistency UX bugs. |

---

## G. CPU-Intensive Operations & Worker Threads

Understanding **I/O-bound vs. CPU-bound work**:
- **I/O-bound** (waiting on PostgreSQL sockets, Redis, or SMTP): Handled efficiently by Node.js's single-threaded async event loop (`async/await`, connection pooling). **Do not use Worker Threads for DB/network queries.**
- **CPU-bound** (tight JS loops, large buffer/string parsing, cryptographic KDFs, PDF layout/compression): Runs on the V8 main thread and blocks **all** concurrent HTTP requests on that Node instance until the loop yields.

| Operation | File & Current Implementation | Classification | Recommended Execution Model | Justification |
| --- | --- | --- | --- | --- |
| **Password Hashing (`scrypt`)** | [lib/auth.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/auth.ts#L27-L53) | CPU-bound (async libuv threadpool) | Keep **Node `crypto.scrypt`** (already runs on libuv worker pool) | `crypto.scrypt` with callback does not block the JS event loop, though under heavy login bursts `UV_THREADPOOL_SIZE` (default 4) can saturate; rate limiting mitigates this. |
| **SCRAM-SHA-256 DB Auth (`pbkdf2Sync`)** | [db/pg-client.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/pg-client.ts#L195) | CPU-bound (**sync**) | Replace custom client with `pg` (or use async `crypto.pbkdf2`) | Removes main-thread blocking during PostgreSQL connection establishment. |
| **Large CSV Parsing & Validation** | [lib/csv.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/csv.ts), [app/api/tasks/import/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/import/route.ts) | CPU + Memory bound (for large files) | **Streaming parser + Separate BullMQ Worker Process** | Parsing a 20MB CSV character-by-character in `parseCsv` locks the event loop and spikes V8 heap. Running streaming CSV validation in a dedicated BullMQ worker process isolates the Next.js web server completely. |
| **PDF Report Generation** | [lib/pdf.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/pdf.ts) (`generateReportPdf`) | CPU-bound (string/PDF assembly) | **BullMQ Worker Process** (plus `worker_threads` inside the worker only if rendering >1,000-page PDFs or heavy charts) | Currently small reports (<50 pages) take a few milliseconds, but multi-thousand-row PDF exports or future chart rendering will block the Next.js event loop. Offloading to the BullMQ worker process keeps the web server responsive without creating a separate microservice. |
| **Report Aggregations** | [lib/analytics.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/analytics.ts) | I/O-bound (PostgreSQL computation) | **Normal async Node.js + SQL aggregation** (cached in Redis or pre-computed) | PostgreSQL performs the counting/grouping; Node just maps small result arrays. No Worker Threads needed. |

**Recommended Worker Architecture**: Keep a single codebase and run a separate Node.js worker entrypoint (`npm run worker` / `workers/index.ts`) alongside the Next.js server (`npm run start`) in Docker/Kubernetes. This shares `db/`, `lib/`, and types without introducing a separate Express/NestJS service.

---

## H. Node.js Asynchronous Programming & Concurrency

1. **Sequential Loops Inside `await` (`lib/reminders.ts`, `app/api/tasks/import/route.ts`, `app/api/projects/route.ts`, `app/api/tasks/[id]/route.ts`, `db/schema.ts`)**:
   - `syncTaskRemindersForUser` awaits `INSERT` one task at a time inside `for (const t of res.rows)`. Replace with a single set-based `INSERT INTO notifications ... SELECT ... ON CONFLICT DO NOTHING`.
   - `POST /api/tasks/import` runs 2–3 `await conn.query(...)` calls per row sequentially. Batch into chunked multi-row `INSERT`s (`500` rows per batch).
   - `POST /api/projects` loops over `uniqueMemberIds` sequentially for `project_members` and `notifications`. Batch both into two bulk `INSERT` statements.
   - `initializeSchemaAndRoles` loops 32 times sequentially for `role_permissions`; batch into one `INSERT` statement (and move to migrations).
2. **Parallel Queries Where Independent**:
   - In [app/api/tasks/[id]/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/%5Bid%5D/route.ts#L69-L108), `task`, `commentsRes`, `activitiesRes`, `projectMembersRes`, and permission checks run sequentially across 7+ `await`s. Once `existing` is authorized, run independent read queries in `Promise.all([...])`. Same for [app/api/projects/[id]/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/projects/%5Bid%5D/route.ts#L67-L113), [app/api/teams/[id]/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/teams/%5Bid%5D/route.ts#L45-L85), [app/api/dashboard/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/dashboard/route.ts#L40-L118), and [lib/analytics.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/analytics.ts#L62-L172).
3. **Uncontrolled Concurrency & Backpressure**:
   - Cap BullMQ worker concurrency explicitly (e.g., `csv-imports`: concurrency `2`, `reports-export`: concurrency `3`, `notifications-email`: concurrency `10`).
   - Stream CSV uploads (`req.body` Web Stream → Node `Readable` → chunked parser) with a strict max upload size (e.g., 5 MB / 10,000 rows) rather than `await file.text()` buffering unbounded files in memory.
   - Stream CSV exports using `ReadableStream` for large datasets instead of concatenating giant strings in `toCsv`.

---

## I. Authentication & Security Audit

### Confirmed Vulnerabilities & IDOR / Access Control Review

1. **[CRITICAL] Arbitrary Role Selection on Registration (`app/api/auth/register/route.ts` lines 15, 56–57)**
   - *Finding*: Client can supply `"role": "ADMIN"` during registration.
   - *Fix*: Remove `role` from `registerSchema`. Always assign `"MEMBER"` on public registration (or allow an `ADMIN` to invite/assign roles inside `/settings`). Bootstrap the initial admin via a CLI seed script or a one-time `ADMIN_BOOTSTRAP_TOKEN` env check, never via client payload.
2. **[CRITICAL] Hardcoded JWT Fallback Secret (`lib/auth.ts` lines 8–13)**
   - *Finding*: `getSecret()` returns a hardcoded literal string if `JWT_SECRET` is undefined.
   - *Fix*: Throw an error on startup if `JWT_SECRET` is missing or `< 32` characters in production.
3. **[HIGH] Cross-Team User Enumeration & Broken Membership Boundaries**
   - *Finding*: `GET /api/users` ([app/api/users/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/users/route.ts)) exposes every registered user in the system to any `MEMBER`. Also, `POST /api/projects`, `POST /api/projects/[id]/members`, `POST /api/tasks`, and `PATCH /api/tasks/[id]` do not enforce that assigned managers/members/assignees belong to the parent team/project.
   - *Fix*: Restrict `GET /api/users` to `ADMIN` (or scope by `?teamId=` / `?projectId=` after verifying the caller belongs to that team/project). In `projects` and `tasks` services, validate that `managerId`/`memberIds` belong to `team_members` for `teamId`, and `assigneeId` belongs to `project_members` for `projectId`.
4. **[HIGH] No Rate Limiting or Brute-Force Protection**
   - *Finding*: `POST /api/auth/login` and `POST /api/auth/register` have no rate limits, enabling credential stuffing and account enumeration (`409` on register).
   - *Fix*: Add sliding-window rate limiting (Redis-backed, e.g., 10 login attempts / 15 min per IP+email; 5 registrations / hour per IP; 100 API req/min per user) and normalize error timing.
5. **[HIGH] No Session Revocation on Logout or Password Change**
   - *Finding*: `POST /api/auth/logout` only deletes the client cookie; stolen JWTs remain valid for 7 days. `POST /api/profile/password` does not invalidate existing tokens.
   - *Fix*: Add `token_version INTEGER NOT NULL DEFAULT 1` to `users`, embed `tokenVersion` in the JWT, increment it on password change / "sign out all devices", and verify it in `getSessionUser()` (or store opaque session IDs in Redis/PostgreSQL).
6. **[MEDIUM] Resource-Level IDOR Check Results**
   - *Verified Safe*: `GET/PATCH/DELETE /api/projects/[id]`, `GET/PATCH/DELETE /api/tasks/[id]`, `GET/POST /api/tasks/[id]/comments`, `GET/PATCH/DELETE /api/teams/[id]`, `POST /api/invitations/[id]/respond`, and `PATCH/DELETE /api/notifications/[id]` all verify ownership/membership (`canAccessProject`, `canManageProject`, `getTaskWithAccess`, `isTeamMember`, `isTeamOwner`, `inviteeId === user.id`, `user_id = $userId`).
   - *Gap Found*: `POST /api/reports` and `GET /api/reports/export` check `accessible` for project filtering, **but** if a `MEMBER` or `MANAGER` passes a `projectId` they do NOT belong to, `buildAnalyticsData` ([lib/analytics.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/analytics.ts#L28-L36)) silently returns empty zeroed stats (`200 OK`) and still inserts a `generated_reports` row instead of returning `403 Forbidden`.
7. **[MEDIUM] Missing Security Headers, CSRF Origin Check & Cookie Hardening**
   - *Finding*: `proxy.ts` sets no security headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`). While `sameSite: "lax"` mitigates most CSRF, state-changing `POST/PATCH/DELETE` routes do not validate `Origin` / `Referer` against the app host.
   - *Fix*: Configure security headers in `next.config.ts` / `proxy.ts`, verify `Origin` on mutating requests, and check `HTTPS` / `x-forwarded-proto` behind reverse proxies so `secure: true` works properly in TLS deployments.
8. **[MEDIUM] File Upload & CSV Export Injection**
   - *Finding*: `POST /api/tasks/import` has no file extension/MIME/byte-size limit. `toCsv` in [lib/csv.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/csv.ts#L65-L71) does not escape leading `=`, `+`, `-`, `@`, `\t`, `\r` (CSV formula injection).
   - *Fix*: Enforce 2–5 MB max upload size and `.csv`/`text/csv` validation; prefix dangerous leading formula characters with `'` in `escapeCsvCell`.
9. **[LOW] Error/Log Hygiene & Input Validation**
   - Validate all route `[id]` params and query UUIDs with `z.string().uuid()`. Replace `console.error(err)` with structured logging that strips cookies, passwords, and raw SQL from client-facing responses.

---

## J. Performance & Scalability Analysis

> *Note: No load tests have been run yet; below is an architectural bottleneck analysis based on the inspected code and queries.*

### Scenario Behavior & Bottlenecks
- **100 Concurrent Users**: Likely functional for basic CRUD, but `ensureSchema()` cold-start contention, unindexed `ILIKE` searches, and synchronous `syncTaskRemindersForUser` write-on-reads will add tail latency.
- **500–1,000 Concurrent Users**:
  - **Connection Pool Exhaustion**: `PgPool` is capped at `12` connections per Next.js instance with no wait timeout and synchronous `pbkdf2Sync` on connect. Multiple Next.js workers or slow `analytics` / `import` queries will exhaust all 12 connections and pile up unbounded `waiters`.
  - **Unbounded List Payloads**: `GET /api/tasks`, `GET /api/projects`, and `lib/analytics.ts` return full unpaginated rows (`SELECT ...` with correlated comment counts), inflating Node heap and serialization time.
  - **Event Loop Blocking**: Simultaneous CSV imports (`parseCsv` + sequential transaction loops) or large PDF exports will stall all other users sharing that Node process.
- **2,000 API Requests/Second (Hypothetical Target)**:
  - **Impossible with current single-process architecture**: Every authenticated request runs at least 2–3 PostgreSQL queries (`getSessionUser()` + `getAccessibleProjectIds()` + main query). At 2,000 RPS, that is 4,000–6,000+ QPS hitting a single PostgreSQL instance through a 12-connection unpooled custom TCP client.
  - **What is required to reach high throughput**:
    1. **Stateless Session Caching / Redis**: Cache user session + permissions in Redis (short TTL e.g. 60s, invalidated on role/password change) to cut `getSessionUser()` DB reads by >90%.
    2. **Dashboard & Analytics Caching**: Cache dashboard KPIs (`dashboard:<userId>` or `<role>:<scope>`) in Redis for 30–60s with event-driven invalidation on task/project mutations.
    3. **Pagination & Projection**: Mandatory `limit` (default 25, max 100) + cursor pagination on all list endpoints.
    4. **Database Scaling**: Replace custom client with `pg` + `PgBouncer` in transaction mode, add the composite/partial/GIN indexes in Section E, and offload read-heavy `/api/reports` queries to a PostgreSQL read replica.
    5. **Horizontal Scaling + Background Workers**: Run multiple stateless Next.js instances behind a load balancer (with Redis for shared rate limits, caches, and BullMQ queues) and separate BullMQ worker containers for CSV/PDF/email/scheduled jobs.

---

## K. Caching Strategy

### Current State
- `next.config.ts` sets `cacheComponents: true` and `partialPrefetching: true`, **but no route uses `"use cache"`, `cacheLife`, `cacheTag`, or `revalidateTag`**.
- Every client fetch uses `{ cache: "no-store" }`, and no Redis cache exists.

### Recommended Caching Boundaries

| Data Type | Cache? | Strategy & Invalidation |
| --- | --- | --- |
| **Role Permissions (`role_permissions`)** | **Yes** | Load once or cache in Next.js (`"use cache"` + `cacheLife("hours")` + `cacheTag("roles")`) or in-memory/Redis; rarely changes. |
| **Dashboard KPIs & Analytics (`/api/dashboard`, `/api/reports`)** | **Yes (Short TTL)** | Cache in Redis per user/project scope (TTL 30–60s) and invalidate keys when tasks/projects in that project are created, updated, imported, or deleted. |
| **Session User Lookup (`getSessionUser`)** | **Yes (Short TTL)** | Cache user record in Redis (`session_user:<userId>`, TTL 60s), explicitly deleted on profile update, role change, or password change. |
| **Task Lists, Task Details, Comments, Notifications, Invitations** | **Do NOT cache long-term** | High mutation frequency and strict real-time RBAC/read-after-write expectations; rely on fast indexed DB queries + pagination instead of stale caches. |

---

## L. Reliability, Testing & Observability Gaps

### 1. Reliability & Failure Recovery
- **Graceful Shutdown**: No `SIGTERM` / `SIGINT` handlers exist to close `PgPool` sockets, drain BullMQ workers, or stop accepting HTTP requests cleanly during deployments.
- **Health Checks**: No `/api/health` (liveness) or `/api/ready` (PostgreSQL + Redis ping) endpoints exist.
- **Duplicate Job / Submission Protection**: No HTTP `Idempotency-Key` support on imports or resource creation; BullMQ jobs must enforce deterministic `jobId`s (`import:${importRecordId}`, `reminder:${key}`) to guarantee at-most-once side effects.

### 2. Testing Strategy (Currently Zero Automated Tests)
- **Unit Tests (Vitest)**: `lib/rbac.ts`, `lib/csv.ts` (quoting, formula escaping, malformed headers), `lib/pdf.ts`, `lib/auth.ts` (scrypt/JWT expiration/tampering), and Zod schemas.
- **Integration / API Tests (Vitest + Testcontainers / dedicated test DB)**:
  - Auth flows, role escalation rejection (`role: "ADMIN"` ignored on register), session invalidation on password change.
  - Cross-team IDOR tests (Member A cannot read/edit/delete Team B's projects, tasks, comments, or reports; Member cannot create projects/teams or import CSVs).
  - Concurrent duplicate team invitations, transaction rollback when task activity/notification fails.
  - CSV partial imports, malformed dates, non-member assignees, oversized payloads.
- **Worker / Queue Tests**: Job retry backoff, DLQ routing on permanent failure, graceful worker shutdown mid-job.
- **E2E & Load Tests**: Playwright suite for Login → Team Invite → Project → Kanban Move → Comment → CSV Import → PDF Export; k6 load tests against realistic seeded datasets (e.g., 10k tasks) to establish real baseline latency/throughput metrics.

### 3. Logging, Monitoring & Observability
- Replace ad-hoc `console.error` calls with **Pino** JSON structured logging carrying `requestId`, `userId`, `route`, `durationMs`, and `statusCode`.
- Add **Sentry** (`@sentry/nextjs`) for frontend + API + worker exception tracking.
- Expose metrics (Prometheus / OpenTelemetry): HTTP p50/p95/p99 latency, PostgreSQL pool active/waiting counts, query duration, BullMQ queue depth/failed jobs, Node.js event-loop lag (`perf_hooks.monitorEventLoopDelay`), and heap RSS.

---

## M. Deployment & Infrastructure

- **Docker Compose ([docker-compose.yml](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/docker-compose.yml))**: Currently only defines `postgres` with hardcoded credentials (`teamflow_password`) and no `app`, `redis`, `worker`, or `pgbouncer` services.
- **Production Checklist**:
  1. Multi-stage `Dockerfile` for Next.js (`output: "standalone"`) + separate `worker` container from the same image.
  2. Add `redis:7-alpine` (with `appendonly yes` persistence for BullMQ) and optional `pgbouncer` in deployment compose/Helm.
  3. Enforce secrets via runtime secret manager (`DATABASE_URL`, strong `JWT_SECRET`, `SMTP_*` / email provider keys, `SENTRY_DSN`); remove hardcoded fallbacks.
  4. Put **Nginx / Caddy / Cloud ALB** in front for TLS (`HTTPS`), HTTP/2, request body size limits, and gzip/brotli compression.
  5. Run database migrations (`npm run db:migrate`) as a CI/CD release step rather than inside app startup.
  6. Configure automated daily `pg_dump` / WAL archiving backups with tested restore drills.

---

## N. Production Readiness Checklist

- [ ] Remove `role` acceptance from public registration and fail fast if `JWT_SECRET` is unset.
- [ ] Replace `db/pg-client.ts` with `pg` (`Pool` with TLS, timeouts, error handlers) and versioned migrations.
- [ ] Validate all UUID params/queries and wrap all Route Handlers in centralized error handling (`try/catch`).
- [ ] Fix `GET /api/users` enumeration and enforce team-membership checks on project/task assignment.
- [ ] Add `zod` explicitly to `package.json` `dependencies` and prune unused packages.
- [ ] Add rate limiting on `/api/auth/*` and `/api/*`, plus CSV upload size limits and formula-injection escaping.
- [ ] Add pagination to all list endpoints and create recommended composite/partial/trigram indexes.
- [ ] Refactor Route Handlers into `repositories/` + `services/` layers.
- [ ] Introduce Redis + BullMQ workers for email notifications, large CSV imports, heavy PDF/CSV exports, and scheduled reminders/cleanup.
- [ ] Convert `/dashboard`, `/projects`, `/teams`, `/tasks`, `/reports`, `/settings` initial loads to Server Components with `<Suspense>` and remove duplicate `/api/auth/me` calls.
- [ ] Add `/api/health` + `/api/ready`, structured Pino logging, Sentry error tracking, and graceful `SIGTERM` shutdown.
- [ ] Implement Vitest integration/IDOR tests and Playwright E2E suite in CI.

---

## O. Prioritized Implementation Roadmap

### P0 — Critical Security, Correctness & Reliability Issues

#### P0.1: Close Public Admin Registration & Hardcoded JWT Secret Fallback
- **Current Implementation**: `registerSchema` in [app/api/auth/register/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/auth/register/route.ts#L11-L58) accepts `role`; `getSecret()` in [lib/auth.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/auth.ts#L8-L13) falls back to a hardcoded string.
- **Identified Problem**: Any user can register as `ADMIN`; missing env var permits token forgery.
- **Proposed Solution**: Force `MEMBER` on public registration (bootstrap admin via seed/CLI), require `process.env.JWT_SECRET` (min 32 chars) at runtime, and add `token_version` to `users` for session invalidation on password change.
- **Why Needed**: Prevents total privilege escalation and session hijacking persistence.
- **Expected Benefit**: Enforces strict authentication trust boundaries.
- **Complexity**: Low
- **Files**: [app/api/auth/register/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/auth/register/route.ts), [lib/auth.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/auth.ts), [app/api/profile/password/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/profile/password/route.ts), [app/register/page.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/register/page.tsx).

#### P0.2: Replace Custom `PgPool` / `PgConnection` with Battle-Tested `pg` & Versioned Migrations
- **Current Implementation**: Custom TCP socket pool in [db/pg-client.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/pg-client.ts) + runtime DDL `ensureSchema()` in [db/index.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/index.ts).
- **Identified Problem**: Hanging promises on socket close/error, no acquire/statement timeouts, synchronous `pbkdf2Sync`, no TLS support, and multi-instance DDL race on startup.
- **Proposed Solution**: Install and use official `pg.Pool` with `ssl`, `connectionTimeoutMillis`, `idleTimeoutMillis`, `statement_timeout`, and `globalThis` singleton in all environments; move DDL into `migrations/*.sql` executed via `npm run db:migrate`.
- **Why Needed**: Eliminates silent request hangs, connection leaks, and cloud Postgres TLS incompatibility.
- **Expected Benefit**: Deterministic database reliability and safe zero-downtime deployments.
- **Complexity**: Medium
- **Files**: [db/pg-client.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/pg-client.ts) (remove), [db/index.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/index.ts), [db/schema.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/db/schema.ts), [package.json](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/package.json).

#### P0.3: Fix Cross-Team User Enumeration, Membership Boundary Checks & `zod` Dependency
- **Current Implementation**: `GET /api/users` returns all users to any role; `POST /api/projects`, `POST /api/projects/[id]/members`, `POST /api/tasks`, and `PATCH /api/tasks/[id]` accept arbitrary user UUIDs; `/api/reports/export` returns `200` on unauthorized `projectId`; `zod` is missing from `package.json`.
- **Identified Problem**: Leaks all user emails/roles across teams; allows assigning users outside a team/project; production builds without devDeps can fail on missing `zod`.
- **Proposed Solution**: Scope `GET /api/users` to Admin or shared team members; enforce `team_members` validation on project member/manager assignment and `project_members` validation on task assignment; return `403` on unauthorized `projectId` in reports; add `zod` to `dependencies`.
- **Why Needed**: Closes multi-tenant data isolation and packaging bugs.
- **Expected Benefit**: Strict workspace isolation and reproducible builds.
- **Complexity**: Low
- **Files**: [app/api/users/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/users/route.ts), [app/api/projects/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/projects/route.ts), [app/api/projects/[id]/members/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/projects/%5Bid%5D/members/route.ts), [app/api/tasks/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/route.ts), [app/api/tasks/[id]/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/%5Bid%5D/route.ts), [lib/analytics.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/analytics.ts), [package.json](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/package.json).

#### P0.4: Centralized API Error Handling, UUID Validation, Upload Bounds & CSV Escaping
- **Current Implementation**: Individual routes parse JSON/params without UUID checks or uniform `try/catch`; `POST /api/tasks/import` has no size/row cap; `lib/csv.ts` lacks formula injection escaping.
- **Identified Problem**: Malformed IDs/JSON cause 500 errors; unbounded CSVs risk OOM; exported CSVs risk formula injection.
- **Proposed Solution**: Introduce `withApiHandler` wrapper, `z.string().uuid()` validation on all `[id]`/query UUIDs, 5 MB / 5,000-row upload guard, and formula-prefix sanitization in `escapeCsvCell`.
- **Why Needed**: Prevents crashes, DoS via large uploads, and client spreadsheet exploits.
- **Expected Benefit**: Consistent `4xx` responses and resilient API behavior.
- **Complexity**: Medium
- **Files**: `lib/http/api-handler.ts` (new), [lib/csv.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/csv.ts), all `app/api/**/route.ts`.

---

### P1 — Important Performance & Architecture Improvements

#### P1.1: Refactor Backend into Services & Repositories + Parallelize Queries + Add Indexes
- **Current Implementation**: SQL, RBAC, and side effects live inside Route Handlers; `getAccessibleProjectIds` adds an extra roundtrip; queries run sequentially; list endpoints have no pagination.
- **Identified Problem**: Duplicated logic, N+1/sequential latency, and full table scans as data grows.
- **Proposed Solution**: Extract `lib/repositories/*` and `lib/services/*`; inline project access via SQL `EXISTS` CTEs; run independent queries in `Promise.all`; add keyset/limit pagination (`GET /api/tasks`, `/api/projects`, `/api/notifications`); apply the composite, partial, and `pg_trgm` indexes from Section E; batch CSV inserts (`500` rows/chunk).
- **Why Needed**: Cuts API query count and latency dramatically while making business logic testable.
- **Expected Benefit**: Faster response times, lower DB CPU, and clean code boundaries.
- **Complexity**: High
- **Files**: `lib/repositories/*`, `lib/services/*`, [lib/access.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/access.ts), [lib/analytics.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/analytics.ts), [app/api/tasks/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/route.ts), [app/api/tasks/[id]/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/%5Bid%5D/route.ts), [app/api/tasks/import/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/import/route.ts).

#### P1.2: Adopt Server Components + `<Suspense>` Streaming & Fix Search/Auth Waterfalls
- **Current Implementation**: Every page in `app/(app)/*` is a Client Component behind a client `/api/auth/me` gate; Dashboard & Notifications duplicate `/api/auth/me` calls; task search is un-debounced.
- **Identified Problem**: Multi-hop loading waterfalls, redundant API traffic, and race conditions on typing.
- **Proposed Solution**: Fetch `initialUser` in `app/(app)/layout.tsx` (Server Component), render initial data on `/dashboard`, `/projects`, `/teams`, `/tasks/[id]`, `/reports`, `/settings` via Server Components + `<Suspense>`, keep interactive boards/modals as Client islands, debounce task search with `AbortController`, and add `error.tsx` boundaries.
- **Why Needed**: Leverages Next.js 16 SSR/streaming instead of treating it as a pure SPA.
- **Expected Benefit**: Faster First Contentful Paint, fewer API roundtrips, and better error recovery.
- **Complexity**: High
- **Files**: [app/(app)/layout.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/(app)/layout.tsx), [components/AuthProvider.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/components/AuthProvider.tsx), [components/AppShell.tsx](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/components/AppShell.tsx), `app/(app)/**/page.tsx`.

#### P1.3: Security Headers, Origin Verification & Rate Limiting
- **Current Implementation**: `proxy.ts` only checks cookie presence; no rate limiting or security headers exist.
- **Identified Problem**: Vulnerable to brute-force login attempts, clickjacking, and missing transport/CSP protections.
- **Proposed Solution**: Add CSP/security headers, CSRF `Origin` checks on mutations, and Redis-backed rate limiting on `/api/auth/*` and `/api/*`.
- **Why Needed**: Standard baseline defense for multi-user SaaS apps.
- **Expected Benefit**: Protects accounts and API capacity from abuse.
- **Complexity**: Medium
- **Files**: [proxy.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/proxy.ts), [next.config.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/next.config.ts), `lib/rate-limit.ts` (new).

---

### P2 — Scalability, Queues & Operational Improvements

#### P2.1: Introduce Redis + BullMQ Workers for Emails, Scheduled Reminders, Large CSV Imports & Async Reports
- **Current Implementation**: `syncTaskRemindersForUser` runs synchronously on reads; CSV imports and PDF exports run inline; no email sender exists.
- **Identified Problem**: Blocks HTTP requests, prevents email delivery, and cannot scale large imports/exports.
- **Proposed Solution**: Add Redis + BullMQ (`notifications-email`, `scheduled-reminders`, `csv-imports`, `reports-export`, `maintenance-jobs`) with a separate `workers/index.ts` entrypoint in the same repo, exponential backoff retries, DLQs, and job status polling in `/import` and `/reports`.
- **Why Needed**: Decouples slow I/O, scheduled jobs, and heavy processing from web latency.
- **Expected Benefit**: Fast consistent API response times and reliable background execution.
- **Complexity**: High
- **Files**: `workers/*` (new), `lib/queues/*` (new), [lib/reminders.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/reminders.ts), [app/api/tasks/import/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/tasks/import/route.ts), [app/api/reports/export/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/reports/export/route.ts), [docker-compose.yml](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/docker-compose.yml).

#### P2.2: Redis Caching Layer for Sessions & Dashboard/Analytics
- **Current Implementation**: Every API request queries PostgreSQL for user session and recomputes aggregations.
- **Identified Problem**: High read amplification under concurrent load.
- **Proposed Solution**: Cache `session_user` (60s TTL) and dashboard/report summaries (30–60s TTL with invalidation on task/project mutations) in Redis.
- **Why Needed**: Reduces DB read load before scaling database instances.
- **Expected Benefit**: Lower p95 latency and higher headroom on PostgreSQL.
- **Complexity**: Medium
- **Files**: `lib/cache/redis.ts` (new), [lib/auth.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/auth.ts), [lib/analytics.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/lib/analytics.ts), [app/api/dashboard/route.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/app/api/dashboard/route.ts).

#### P2.3: Automated Test Suite, Structured Logging, Health Checks & Production Docker Setup
- **Current Implementation**: Zero automated tests, `console.error` logging, no `/api/health`, Postgres-only `docker-compose.yml`.
- **Identified Problem**: Regressions and production incidents cannot be caught or diagnosed reliably.
- **Proposed Solution**: Add Vitest unit + API/IDOR integration tests, Playwright E2E suite, Pino structured logging with `x-request-id`, Sentry integration, `/api/health` + `/api/ready`, graceful `SIGTERM` shutdown, and multi-stage Dockerfiles + CI workflow.
- **Why Needed**: Required for safe production operation and continuous delivery.
- **Expected Benefit**: High confidence deployments and rapid incident debugging.
- **Complexity**: Medium–High
- **Files**: `tests/**` (new), `app/api/health/route.ts` (new), `lib/logger.ts` (new), `Dockerfile` (new), [docker-compose.yml](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/docker-compose.yml).

---

### P3 — Optional Optimizations & Future Enhancements
1. **Fix Tailwind v4 Build Pipeline ([next.config.ts](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/next.config.ts), [package.json](file:///c:/Users/Sanjaikumar/Desktop/straw-hat-devs/youtube/vibe-coding-vs-structure-engineering/team-flow/package.json))**: Install `@tailwindcss/postcss` and configure `postcss.config.mjs` cleanly (or resolve Turbopack root config) and remove unused `drizzle-kit` / unused `@types/*`. *(Complexity: Low)*
2. **Real-Time Updates via SSE / WebSockets**: Stream live Kanban moves, task comments, and notification bell updates to connected team members instead of refresh/polling. *(Complexity: Medium)*
3. **PostgreSQL Read Replica & PgBouncer Pooling**: Route heavy `/api/reports` queries to a read replica and place `PgBouncer` in front of PostgreSQL when scaling Next.js + worker replicas horizontally. *(Complexity: Medium)*
4. **Load Testing Suite (k6)**: Add reproducible load tests (100 / 500 / 1,000 VUs) against seeded 50k-task datasets to measure true throughput and tune pool/worker concurrency empirically. *(Complexity: Low–Medium)*
