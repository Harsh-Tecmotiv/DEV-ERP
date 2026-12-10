# ERP Personnel — PHASE 8 Design: Audit Logs, Settings, Announcements and Final Integration

**Date:** 2026-12-10
**Status:** Approved (role pattern: user delegates each phase; decisions recorded below)
**Stack:** TypeScript monorepo, React (Vite) + NestJS + PostgreSQL + Prisma

---

## 1. Intent and why

Close the loop on accountability and administration: every meaningful action is recorded, people can manage their own profile and preferences, Admins can tune the organization, managers can publish announcements, and all earlier modules are checked against each other for broken routes, inconsistent permissions, and duplicated logic.

---

## 2. Current state (audit)

- No audit trail exists anywhere.
- `SettingsPage` only shows the current user and a change-password form; `User` has no avatar or notification preferences.
- No organization/system settings storage.
- Announcements are a one-shot Admin broadcast (`POST /notifications/announcements`); there is no persisted announcement, audience, schedule, expiry, or priority.
- The sidebar links `/team` but no route exists (a real integration break).
- `AuthGuard` sets `request.user`, so a global interceptor can see the actor.
- The global response envelope and `@Auth(...)` decorator are consistent across modules.

---

## 3. Goals, non-goals, anti-goals

### Goals
- Append-only audit log of security-relevant and business actions with actor, action, entity, timestamp, and payload.
- Self-service profile: details, photo, password, notification preferences, account info.
- Admin settings: organization, user management, notifications, reporting, system preferences.
- Persisted announcements with title, description, audience, publish/expiry dates, priority, and recipient notifications.
- One integration pass that fixes broken routes and confirms permissions and data relationships.

### Non-goals
- A SIEM/export pipeline, log retention policies, or tamper-proof hashing chains.
- Real file storage for avatars (attachments are metadata-only today; avatars are URLs).
- Per-announcement read receipts.

### Anti-goals
- Any role can edit or delete audit records.
- Audit payloads contain passwords or tokens.
- A Sub-Admin publishes outside their team or reads another team's announcements.
- Notification preferences are stored but ignored.
- Duplicated announcement logic in two modules.

---

## 4. Constraints

- TDD for backend behavior; permissions backend-enforced.
- Append-only audit: the API exposes create (internal) and Admin-only read; no update/delete.
- No new runtime dependencies.
- The repo is not a Git repository: skip commit steps; each task ends with a green test run.

---

## 5. Approaches considered

| Decision | Options | Chosen | Why |
|---|---|---|---|
| Audit capture | Explicit calls in every service vs global interceptor | **Global interceptor** (+ a service API for explicit before/after later) | One DRY path covers every module; no constructor churn across dozens of specs. |
| Audit storage | Log file vs Prisma table | **Prisma `AuditLog`** | Queryable, filterable, admin-only read, survives restarts. |
| Settings storage | Columns on a table vs key/value | **`SystemSetting` key/value (Json)** | New preferences need no migration; one validated schema in the service. |
| Announcements | Extend notifications vs own model | **Own `Announcement` model**; notifications are the delivery | Scheduling, expiry, audience, and priority are announcement concerns; delivery reuses `NotificationService`. |
| Old broadcast endpoint | Keep vs remove | **Remove** (frontend never calls it) and keep one implementation | Avoids duplicated business logic. |
| Profile updates | Extend `PATCH /users/:id` vs own module | **`profile` module** (`/profile`) | Employees may edit themselves; the users controller is Admin/Sub-Admin only. |
| Avatar | File upload vs URL | **URL string on `User`** | Consistent with the metadata-only attachment pattern; no storage infrastructure. |

---

## 6. The how (decisions)

### 6.1 Prisma schema

```prisma
model User {
  avatarUrl              String?
  notificationPreferences Json?   // { email, inApp, push }
}

model AuditLog {
  id         String   @id @default(uuid()) @db.Uuid
  actorId    String?  @db.Uuid
  actor      User?    @relation("AuditActor", fields: [actorId], references: [id], onDelete: SetNull)
  action     String   // e.g. "TASK_UPDATE", "AUTH_LOGIN"
  entityType String   // e.g. "Task", "User", "Announcement"
  entityId   String?
  before     Json?
  after      Json?
  metadata   Json?
  ipAddress  String?
  userAgent  String?
  createdAt  DateTime @default(now())
  @@index([actorId])
  @@index([entityType, entityId])
  @@index([createdAt])
}

model Announcement {
  id          String    @id @default(uuid()) @db.Uuid
  title       String
  description String
  audience    String    @default("ALL") // ALL | SUB_ADMINS | EMPLOYEES | TEAM
  priority    String    @default("NORMAL") // LOW | NORMAL | HIGH
  publishAt   DateTime  @default(now())
  expiresAt   DateTime?
  createdById String    @db.Uuid
  createdBy   User      @relation("AnnouncementAuthor", fields: [createdById], references: [id])
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
  @@index([audience, publishAt])
}

model SystemSetting {
  key         String   @id
  value       Json
  category    String
  updatedById String?  @db.Uuid
  updatedAt   DateTime @updatedAt
}
```

### 6.2 Audit logs

- `AuditInterceptor` (global, provided through `AuditModule` as `APP_INTERCEPTOR`) records every mutating request (`POST/PATCH/PUT/DELETE`):
  - actor: `req.user.id`, or the response `user.id` for login;
  - action: `<METHOD> <controller path>` (e.g. `PATCH /tasks/:id`);
  - entityType: the controller segment (`tasks` → `Task`); entityId: `req.params.id ?? response.id`;
  - after: the request body with `password`, `currentPassword`, `newPassword`, `token`, `refreshToken`, `p256dh`, `auth` removed;
  - ipAddress/userAgent from the request.
- Failures in auditing never fail the business request (logged, not thrown).
- `GET /audit-logs?actorId&entityType&action&startDate&endDate&page&limit` is **Admin only**; no update/delete route exists.
- Protection: append-only API surface, Admin-only read, `onDelete: SetNull` so deleting an actor keeps the trail.

### 6.3 Profile settings (`/profile`)

- `GET /profile` → current user + profile (id, email, role, avatarUrl, notificationPreferences, createdAt, lastLoginAt, department, employeeId, manager).
- `PATCH /profile` → `{ avatarUrl?, notificationPreferences? }` (own account only; zod-validated object of booleans).
- `POST /auth/change-password` stays the password path.
- `NotificationService.createNotification` honors `notificationPreferences`: `push` and `email` default to on when unset; in-app persistence always happens. In-app preference `inApp: false` suppresses SSE publish only.

### 6.4 Admin settings (`/settings` API)

- `GET /settings` (Admin) → defaults merged with stored values.
- `PATCH /settings` (Admin) → `{ values: Record<string, unknown> }`, each key validated against its definition.
- Key definitions (category, default):
  - `organization.name` (Organization, "ERP Personnel"), `organization.email`, `organization.timezone` (default local)
  - `users.defaultRole` (User management, "EMPLOYEE"), `users.allowSubAdminInvites` (false)
  - `notifications.emailEnabled` (true), `notifications.pushEnabled` (true), `notifications.reminderHour` (9)
  - `reporting.workdayHours` (8), `reporting.requireDailyReport` (true), `reporting.reviewSlaHours` (48)
  - `system.itemsPerPage` (20), `system.dateFormat` ("yyyy-mm-dd")

### 6.5 Announcements (`/announcements`)

- `POST /announcements` (`ADMIN`, `SUB_ADMIN`) body `{ title, description, audience?, priority?, publishAt?, expiresAt? }`.
  - Admin audiences: `ALL | SUB_ADMINS | EMPLOYEES`.
  - Sub-Admin: audience forced to `TEAM` (their managed employees).
  - Recipients are resolved, de-duplicated, and notified through `NotificationService` with category `ANNOUNCEMENT`, link `/announcements`, dedupe `ANNOUNCEMENT:<announcementId>:<userId>`.
- `GET /announcements` (all roles) → published (`publishAt <= now`) and not expired, filtered to the caller's audience; Sub-Admins also see their own team announcements; managers see a `canManage` flag.
- `PATCH /announcements/:id`, `DELETE /announcements/:id` → author or Admin.
- Remove `POST /notifications/announcements` and `NotificationService.announce` (unused by the web app) so there is one implementation.

### 6.6 Frontend

- `SettingsPage`: Profile details, avatar (URL + preview), notification preferences, change password, account information; plus an Admin section (organization, user management, notifications, reporting, system preferences) rendered for Admins.
- `AnnouncementsPage` at `/announcements`: list for everyone; create/edit form and delete for Admin and Sub-Admin (audience options depend on role).
- `AuditLogsPage` at `/audit-logs` (Admin only): filters (actor, entity type, action, date range) and a paginated table with expandable before/after JSON.
- `TeamPage` at `/team` (Admin/Sub-Admin): the route that was missing, listing scoped people and their managers.
- Sidebar: add Announcements (all), Audit Logs (Admin); keep Settings.
- API client additions: `profileApi`, `settingsApi`, `auditApi`, `announcementsApi`.

### 6.7 Integration review

- Verify every sidebar href has a route and every route has an entry (or is reachable): `/dashboard`, `/team` (new), `/users`, `/tasks`, `/reports`, `/daily-report`, `/daily-reports/manager`, `/reports/history`, `/notifications`, `/calendar`, `/announcements` (new), `/audit-logs` (new), `/settings`.
- Confirm each module's `@Auth` roles match its page's visibility.
- Full suite + typecheck + build for API and web.

---

## 7. Verification

- API unit tests: audit sanitization/actor/entity extraction and interceptor skip of GET, audit read filters + Admin-only controller, profile self-update + preference validation + preference honored by notifications, settings defaults/merge/validation/Admin-only, announcement audience resolution per role + Sub-Admin team restriction + expiry filtering + author/Admin mutations + notification dedupe.
- `npx jest --silent`, `npx tsc --noEmit -p tsconfig.json` (API), `npx tsc`, `npx vite build` (web).

**Results (2026-12-10):**
- `npx jest --silent` (API): 22 suites, 193 tests passed.
- `npx tsc --noEmit -p tsconfig.json` (API): clean.
- `npx tsc` (web): clean.
- `npx vite build` (web): succeeds (bundle-size advisory only).
- Route audit: every sidebar href resolves (`/team`, `/announcements`, `/audit-logs` were missing routes and were added).

---

## 8. Acceptance criteria mapping

| Criterion | Verification |
|---|---|
| Modules work together | Integration route/permission checklist + full suite |
| No broken routes | Sidebar ↔ App route audit |
| No inconsistent permissions | `@Auth` role matrix per module |
| No duplicated business logic | One announcement implementation; shared scope helpers |

**Left to the builder:** exact settings copy, avatar placeholder, and the audit entity-name mapping table.
