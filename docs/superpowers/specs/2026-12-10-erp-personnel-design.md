# ERP Personnel — Technical Design Document

**Date:** 2026-12-10  
**Author:** Senior Full-Stack Architect  
**Status:** Proposed (pending human approval)  
**Stack:** Option A — TypeScript monorepo, React (Vite) + NestJS + PostgreSQL + Prisma

---

## 1. Intent and why

Build ERP Personnel, a secure internal ERP platform for a development team, enforcing a three-role reporting hierarchy:

- **Admin** — full organizational authority; manages Sub-Admins and employees; assigns employees to Sub-Admins or manages them directly; sees all reports and tasks.
- **Sub-Admin** — manages only their assigned employees' tasks and daily work updates; sees team-specific reports; cannot access other Sub-Admins' employees or any Admin accounts.
- **Employee** — manages own profile, assigned tasks, daily work updates, personal calendar and notifications.

PHASE 0 is discovery and technical planning only — no product code is written in this phase. The deliverable is this design document plus an implementation roadmap, to be reviewed before development begins.

---

## 2. Current project state (technical audit)

The repository at `C:\Users\hkp12\Downloads\Dev-ERP` is effectively empty: it contains only a `skills/frontend-design/SKILL.md` reference file. There is no existing frontend, backend, database schema, authentication, API, or deployment configuration.

| Audit area | Finding |
|---|---|
| Frontend architecture & routing | None exists |
| Backend architecture & API structure | None exists |
| Database schemas & relationships | None exists |
| Authentication & authorization | None exists |
| User roles & permissions | None exists |
| Reusable components | None exists |
| UI design system | None exists |
| Notification infrastructure | None exists |
| Testing framework | None exists |
| Deployment & env configuration | None exists |

**Conclusion:** This is a greenfield build. Nothing needs to be preserved; everything is missing. PHASE 0 therefore produces the plan rather than auditing working code.

---

## 3. Goals, non-goals, anti-goals

### Goals
- Secure authentication and session management for all three roles.
- Backend-enforced RBAC; frontend role checks are UI convenience only.
- Admin → Sub-Admin → Employee reporting hierarchy, plus Admin → direct employee management.
- Role-specific dashboards (PHASE 2) fed by real backend APIs, with loading/empty/error/success states.
- Fully responsive UI (desktop, tablet, mobile).
- Meaningful tests for every implemented module (unit + integration).
- No hardcoded/dummy data in production paths; no exposed secrets or sensitive employee data.

### Non-goals (out of scope for now)
- Multi-tenant organization support (single internal org only).
- Public self-registration with arbitrary role assignment.
- Real-time notifications (WebSockets); polling or standard toast notifications only.
- Mobile native apps; responsive web only.
- Payments, billing, or integrations with external HR/payroll systems.

### Anti-goals (what would constitute failure even if it technically works)
- A Sub-Admin or Employee can reach another employee's private data via the API.
- Admins can be created through public signup.
- Statistics on dashboards are fabricated instead of real database records.
- Secrets or credentials committed to the repository.

---

## 4. Constraints (non-negotiable, from global rules)

- Reuse the established technology stack; do not replace working functionality unnecessarily.
- Modular, reusable, maintainable architecture; do not rewrite the whole application for a new module.
- Frontend + backend validation on every input.
- Permissions enforced on the backend, not just by hiding frontend buttons.
- Transactions/consistency for multi-table writes (e.g., reassigning a reporting manager while preserving historical tasks/reports).
- Loading, empty, error, success states on all relevant screens.
- Fully responsive.
- No dummy/hardcoded production data.
- No exposed secrets or sensitive employee data.
- Meaningful tests per module.
- Phase-gated: do not start PHASE N+1 until PHASE N passes acceptance criteria.

---

## 5. Approaches considered

| Approach | Summary | Trade-offs | Verdict |
|---|---|---|---|
| **A — TypeScript monorepo: React (Vite) + NestJS + PostgreSQL + Prisma** | One language end-to-end; shared types; Prisma models the reporting hierarchy; NestJS gives modular controllers/guards for RBAC. | More initial wiring than a batteries-included framework; auth/sessions hand-rolled. | **Selected.** Best fit for an internal dev-team ERP with fine-grained backend RBAC and separable frontend/API. |
| B — Next.js (App Router) + PostgreSQL + Prisma + NextAuth | Frontend + API in one repo; built-in session handling. | Couples frontend to Next.js; RBAC hand-rolled in middleware; less clean separation of admin portals. | Rejected — tighter coupling than desired for this ERP. |
| C — Django + React + PostgreSQL | Django gives auth, groups/permissions, admin UI out of the box. | Two languages; duplicated validation logic; context switching. | Rejected — TypeScript end-to-end is preferred for this team. |

### Why the others don't fit
- **B** binds the admin portal to Next.js routing and makes a clean API boundary harder; the ERP benefits from a distinct backend service.
- **C** splits the stack across Python and TypeScript, conflicting with "reuse the existing technology stack" where the team is a development team (TypeScript-native) and with shared-type benefits.

---

## 6. The how (decisions)

### 6.1 Project structure (monorepo)

```
erp-personnel/
├── packages/
│   ├── api/              # NestJS backend (TypeScript)
│   ├── web/              # React Vite frontend (TypeScript)
│   └── shared/           # Shared types, constants, validation schemas
├── prisma/               # Prisma schema + migrations (at repo root, shared by api)
├── docs/                 # Design docs, API specs
├── docker-compose.yml    # Postgres + (optional) Redis for sessions
├── package.json          # Workspace root
└── turbo.json / nx.json  # Task orchestrator (Turborepo or Nx)
```

`packages/shared` holds: role constants, permission masks, Zod validation schemas used by both API and Web, and TypeScript interfaces for API contracts.

### 6.2 Authentication approach

- **Session-based auth** with HTTP-only, Secure, SameSite=Strict cookies (JWT inside the session cookie, or opaque session token). Sessions are stored server-side (PostgreSQL table or Redis if available); short-lived access token + refresh rotation is optional at this stage.
- **Password hashing:** bcrypt (or Argon2id) with salt, minimum 12 characters enforced.
- **Endpoints:** `POST /auth/login`, `POST /auth/logout`, `POST /auth/change-password`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET /auth/me`.
- **Password reset:** single-use, time-bound (15 min) token stored hashed in DB; emailed (or logged to a local dev file in development — never real SMTP secrets committed).
- **Account creation:** Admin-only invitation flow (`POST /auth/invite`) — Admin creates Sub-Admin or Employee accounts with a temporary password and a mandatory first-login change. Public signup is disabled; no self-service role escalation.
- **Account activation/deactivation:** `isActive` flag on user; deactivated users cannot authenticate; their records and history are preserved (soft delete semantics).
- **Persistence:** cookie session survives browser restart; `GET /auth/me` validates on each page load to mount the current user + role.

### 6.3 Database schema (Prisma)

Core models (simplified; full schema in `prisma/schema.prisma`):

```
User (id, email, passwordHash, role: ADMIN | SUB_ADMIN | EMPLOYEE, isActive, invitedById, createdAt, updatedAt)
  ├─ EmployeeProfile (userId PK, employeeId, reportingManagerId -> User, subAdminId -> User, department, hireDate)
  ├─ Task (id, title, description, status, priority, assigneeId -> User, createdById -> User, dueDate, completedAt)
  └─ DailyReport (id, userId -> Employee, reportDate, content, hoursWorked, submittedAt, status)
```

**Reporting hierarchy rules (enforced in Prisma relations + service layer):**
- Each `EmployeeProfile` has exactly one `reportingManagerId` (User) — either a Sub-Admin or an Admin directly.
- `subAdminId` on EmployeeProfile is nullable; when set, the employee belongs to that Sub-Admin's team. When null and reportingManager is an Admin, the employee is directly managed by the Admin.
- Admin users have no reporting manager (null).
- Sub-Admin users have `reportingManagerId` = an Admin (the org admin who created them).
- Historical tasks and daily reports remain tied to `assigneeId`/`userId` (immutable foreign keys), so changing an employee's Sub-Admin does not alter past records.

**Indexes for permission queries:** `(role, isActive)`, `(subAdminId, isActive)`, `(reportingManagerId)`, `(assigneeId, status)`.

### 6.4 API architecture

- **Style:** REST, resource-oriented (`/users`, `/employees`, `/sub-admins`, `/tasks`, `/daily-reports`, `/auth`, `/reports`, `/dashboard`).
- **Versioning:** `/api/v1/...` prefix.
- **Error format:** consistent JSON `{ error: { code, message, details? } }` with appropriate HTTP status codes (400, 401, 403, 404, 409, 500).
- **Validation:** Zod schemas on every request body/query in `packages/shared`, reused by frontend.
- **RBAC middleware:** NestJS guards/decorators — `@Roles(Role.ADMIN)`, `@UseGuards(RolesGuard)`, plus organization-scope checks (Sub-Admin can only touch users where `subAdminId` matches their own id or `reportingManagerId` matches).
- **Middleware chain:** auth → tenant/scope resolution → role guard → resource-specific ownership guard → controller.
- **Transactions:** Prisma `$transaction` for reassigning reporting manager + validating no orphaned tasks; task status transitions.

### 6.5 Frontend route plan

| Route | Role | Purpose |
|---|---|---|
| `/login` | Public | Login |
| `/forgot-password` | Public | Password reset request |
| `/reset-password` | Public | Token-based reset |
| `/dashboard` | All | Role-specific dashboard (redirect based on role) |
| `/admin/users` | Admin | User management (employees + Sub-Admins) |
| `/admin/users/create` | Admin | Create user |
| `/admin/users/:id/edit` | Admin | Edit user / activate-deactivate / reassign manager |
| `/admin/reports` | Admin | All organizational reports |
| `/sub-admin/team` | Sub-Admin | Assigned employees list |
| `/sub-admin/team/:id` | Sub-Admin | Employee detail + tasks + daily reports |
| `/sub-admin/reports` | Sub-Admin | Team-specific reports |
| `/employee/tasks` | Employee | My assigned tasks |
| `/employee/daily-report` | Employee | Submit daily work update |
| `/employee/profile` | Employee | Personal profile |
| `/settings` | All | Change password, profile settings |

**Protected routes:** all except `/login`, `/forgot-password`, `/reset-password`. Role-based guards on the frontend redirect unauthorized users; backend enforces the real authorization.

**Layout:** sidebar navigation, top nav bar, user profile menu, notification icon, breadcrumbs, responsive sidebar (collapsible/hidden on mobile), main content area, consistent page headers. Reusable tables, cards, modals.

### 6.6 Required frontend pages (PHASE 0 inventory)
1. Login / Forgot password / Reset password
2. Role-based dashboard (Admin, Sub-Admin, Employee variants)
3. Admin user management (list + create + edit + activate/deactivate + reassign manager)
4. Sub-Admin team view
5. Employee tasks + daily report submission
6. Settings / change password
7. Not-found / unauthorized pages

### 6.7 Security considerations

- RBAC enforced in NestJS guards on every protected route; frontend hiding is never sufficient.
- Passwords hashed with bcrypt/argon2; never stored or logged in plain text.
- Session cookies: `HttpOnly`, `Secure`, `SameSite=Strict`; short TTL with refresh rotation.
- Password-reset tokens: single-use, hashed storage, 15-minute expiry, rate-limited.
- Account deactivation invalidates sessions (session revocation on deactivation).
- No sensitive employee data (salary, contact details beyond what's required) exposed in list endpoints; detailed views require ownership or Admin scope.
- Environment variables for secrets (`DATABASE_URL`, `SESSION_SECRET`, `BCRYPT_SALT_ROUNDS`); `.env.example` committed without real values; `.env` in `.gitignore`.
- Input validation via Zod on both sides to prevent injection and malformed data.
- CORS restricted to the frontend origin.

### 6.8 Development dependencies

| Category | Packages |
|---|---|
| Runtime (api) | @nestjs/core, @nestjs/common, @nestjs/config, @nestjs/guard, prisma, @prisma/client, bcrypt/argon2, cookie-parser, zod, class-validator/class-transformer |
| Runtime (web) | react, react-dom, react-router-dom, zod, react-hook-form, @tanstack/react-query, lucide-react, tailwindcss, clsx/tailwind-merge |
| Dev | typescript, vitest (or jest), @testing-library/react, supertest (api), prisma, eslint, prettier, husky, lint-staged |
| DB | postgresql (dev via docker-compose) |

### 6.9 Potential technical risks and mitigations

| Risk | Mitigation |
|---|---|
| Privilege escalation via frontend-only checks | Backend guards on every endpoint; integration tests assert 403 for unauthorized roles. |
| Orphaned historical data when reassigning managers | Immutable FKs (assigneeId/userId never change); Prisma transactions for manager reassignment. |
| Session theft | HttpOnly Secure SameSite cookies; short TTL; revoke on password change/deactivation. |
| Password reset token abuse | Single-use, hashed in DB, 15-min expiry, rate limit per email/IP. |
| Hardcoded secrets | Env vars only; `.env` gitignored; CI fails on committed secrets (detect-secrets or simple grep). |
| Dashboard showing fake data | All stats from real API; acceptance criteria require DB-backed statistics; tests seed real records. |
| Mobile layout breakage | Tailwind responsive prefixes; test at 320px, 768px, 1024px breakpoints. |

---

## 7. Phase-wise implementation checklist

### PHASE 0 — Discovery & Technical Planning (this document)
- [ ] Technical audit of existing codebase (complete — greenfield)
- [ ] Proposed architecture & stack selected (Option A)
- [ ] Database schema designed (Prisma)
- [ ] API module plan (endpoints, RBAC guards, error format)
- [ ] Frontend route plan
- [ ] Security considerations documented
- [ ] Development dependencies listed
- [ ] Technical risks & mitigations documented
- [x] **This design document written**
- [ ] **Human approval of design doc** ← BLOCKER for all implementation

### PHASE 1 — Authentication, User Management & RBAC
- [ ] Monorepo scaffold (api, web, shared, prisma)
- [ ] Prisma schema + migrations (User, EmployeeProfile, Task, DailyReport)
- [ ] Auth module: login/logout, session cookies, /auth/me
- [ ] Password hashing (bcrypt/argon2), change-password
- [ ] Forgot/reset password flow (time-bound single-use tokens)
- [ ] Account invitation (Admin creates Sub-Admin/Employee), activation/deactivation
- [ ] RBAC guards: @Roles, organization-scope checks
- [ ] Protected routes on frontend; role-based redirects
- [ ] Admin user management UI: list, search, filters, role labels, status, reporting manager, create/edit, activate/deactivate, reassign manager
- [ ] Tests: auth (unit + integration), RBAC (integration), user management API

### PHASE 2 — Role-Based Dashboards & Application Layout
- [ ] Shell layout: sidebar, top nav, profile menu, notification icon, breadcrumbs, responsive main content
- [ ] Reusable components: tables, cards, modals, page headers
- [ ] Admin dashboard: totals, task stats, daily reports, employee progress, deadlines, charts (real API)
- [ ] Sub-Admin dashboard: team stats, tasks, daily reports, deadlines, team calendar
- [ ] Employee dashboard: my tasks, today's priorities, deadlines, report status, calendar, notifications
- [ ] Loading/empty/error/success states on all dashboard views
- [ ] Responsive verification (mobile/tablet/desktop)
- [ ] Tests: dashboard API per role, component tests

---

## 8. Acceptance criteria mapping

| Criterion | Where verified |
|---|---|
| All three roles authenticate successfully | PHASE 1 auth tests |
| Admin manages Sub-Admins and employees | PHASE 1 user-management API + UI tests |
| Admin directly manages employees | PHASE 1 EmployeeProfile reportingManager logic |
| Admin assigns employees to Sub-Admins | PHASE 1 reassign-manager endpoint + transaction test |
| Sub-Admins cannot access unauthorized employees | PHASE 1 RBAC integration tests (403 assertions) |
| Employees cannot access other employees' private info | PHASE 1 RBAC integration tests |
| Unauthorized API requests rejected | PHASE 1 auth/RBAC tests (401/403) |
| Authentication and permission tests pass | PHASE 1 test suite |
| Each role sees its own dashboard | PHASE 2 dashboard tests per role |
| Statistics reflect actual DB records | PHASE 2 dashboard API (seeded data) |
| Data filtered by organizational permissions | PHASE 2 API scope tests |
| UI responsive across screen sizes | PHASE 2 responsive checks |
| Dashboard navigation functional | PHASE 2 e2e/component tests |

---

## 9. Open questions / left to the builder

1. **ORM:** Prisma is proposed; confirm or suggest an alternative (Drizzle, TypeORM).
2. **Session store:** PostgreSQL table vs Redis for sessions — Redis optional via docker-compose; confirm.
3. **Email delivery:** Password-reset emails — use a local dev file/Log channel in development; what SMTP provider in production?
4. **Charts library:** Recharts or Chart.js for dashboard charts — confirm preference.
5. **Task orchestrator:** Turborepo vs Nx vs plain npm workspaces — confirm.
6. **Testing framework:** Vitest vs Jest — confirm.

**Please review this design document. Once you approve it (and answer any open questions above), I will proceed to PHASE 1 implementation, writing tests first per the test-driven-development skill. Nothing is built until you give the go-ahead.**
