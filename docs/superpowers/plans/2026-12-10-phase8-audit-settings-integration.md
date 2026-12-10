# Phase 8 — Audit Logs, Settings and Final Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship an append-only audit log, self-service profile settings, Admin system settings, persisted announcements with notifications, and a final integration pass.

**Architecture:** Four NestJS modules (`audit`, `profile`, `settings`, `announcements`) over new Prisma models, with a global audit interceptor, a shared notification pipeline, and React pages wired into the existing sidebar/router.

**Tech Stack:** TypeScript, NestJS 11, Prisma 6, Jest, React 18, React Router 7, Tailwind.

**Spec:** `docs/superpowers/specs/2026-12-10-phase8-audit-settings-integration-design.md`

## Global Constraints

- TDD: failing test first, then implementation.
- Backend-enforced permissions; no client-trusted scope.
- Audit records are append-only and Admin-readable only; never store passwords or tokens.
- No new runtime dependencies.
- The repo is not a Git repository: skip commits; each task ends with a green test run.

## Review Focus

- Audit payloads must not contain `password`, `currentPassword`, `newPassword`, `token`, or push keys.
- An Employee must not read audit logs, change another user's profile, or edit settings.
- A Sub-Admin must not publish an announcement outside their team or read another team's announcements.
- Notification preferences off must actually suppress push/email (default on when unset).
- Expired or future announcements must not appear in the list.
- `/team` must resolve instead of 404.

---

### Task 1: Schema and Prisma client

**Files:** `prisma/schema.prisma`; `packages/api/src/__mocks__/prisma.mock.ts`

- [ ] Add `User.avatarUrl`, `User.notificationPreferences`, and the `AuditLog`, `Announcement`, `SystemSetting` models from the design (plus the User relations `auditLogs`, `announcements`).
- [ ] Run `npx prisma generate`.
- [ ] Add `auditLog`, `announcement`, `systemSetting` mocks (`create/findMany/count/findUnique/update/delete/upsert`) to `prisma.mock.ts`.
- [ ] `npx tsc --noEmit` → clean.

---

### Task 2: Audit module

**Files:** Create `packages/api/src/audit/audit.service.ts`, `audit.interceptor.ts`, `audit.controller.ts`, `audit.module.ts`; tests `audit.service.spec.ts`, `audit.interceptor.spec.ts`.

**Interfaces:**
- `AuditService.record(input: { actorId?; action; entityType; entityId?; before?; after?; metadata?; ipAddress?; userAgent? }): Promise<void>` (never throws).
- `AuditService.findAll(query: { actorId?; entityType?; action?; startDate?; endDate?; page?; limit? })`.
- `sanitizeAuditPayload(body: unknown): any` (exported; strips password/token/push-key fields recursively).
- `AuditInterceptor` (global via `APP_INTERCEPTOR`).

- [ ] **Step 1: Failing tests**
  - `sanitizeAuditPayload({ email, password: "x", nested: { token: "t" } })` → no `password`, no `nested.token`, keeps `email`.
  - Interceptor: a `PATCH /tasks/abc` request with `req.user = { id: "u1" }`, `req.params.id = "abc"`, body `{ status: "DONE" }` calls `audit.record` with `{ actorId: "u1", action: "PATCH /tasks/:id", entityType: "Task", entityId: "abc" }` and sanitized `after`.
  - Interceptor: a `GET` request is not audited.
  - Interceptor: a failing `audit.record` does not reject the request.
  - `findAll` maps filters and paginates (`{ auditLogs, total, page, limit }`).
- [ ] **Step 2:** Run `npx jest src/audit --silent` → FAIL.
- [ ] **Step 3: Implement** per the design; action uses `req.route?.path` when available (`<METHOD> <baseUrl><route.path>`), entity type from the first path segment mapped via `ENTITY_NAMES`, controller exposes only `@Get()` with `@Auth(Role.ADMIN)`.
- [ ] **Step 4:** Run → PASS.

---

### Task 3: Profile settings

**Files:** Create `packages/api/src/profile/profile.service.ts`, `profile.controller.ts`, `profile.module.ts`; test `profile.service.spec.ts`; modify `packages/api/src/notifications/notification.service.ts` (+ spec) and `notification.module.ts`.

**Interfaces:**
- `ProfileService.getProfile(userId)` / `updateProfile(userId, data: { avatarUrl?: string | null; notificationPreferences?: { email?; inApp?; push? } })`.
- `GET /profile`, `PATCH /profile` (any authenticated role, own account only).
- `notificationPreferencesSchema` in `@erp/shared`.

- [ ] **Step 1: Failing tests**
  - `updateProfile` updates only the current user id and returns no `passwordHash`.
  - Invalid preferences (non-boolean) rejected by zod.
  - `createNotification` skips `pushService.sendToUser` when `notificationPreferences.push === false`, skips email when `email === false`, and still persists the row; defaults to sending when preferences are null.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; in `createNotification` the user include selects `notificationPreferences`.
- [ ] **Step 4:** Run `npx jest src/profile src/notifications --silent` → PASS.

---

### Task 4: Admin settings

**Files:** Create `packages/api/src/settings/settings.service.ts`, `settings.controller.ts`, `settings.module.ts`; test `settings.service.spec.ts`.

**Interfaces:**
- `SETTING_DEFINITIONS: Record<string, { category; default }>` (keys in the design).
- `SettingsService.getAll()` → `{ settings: { key, category, value }[] }` merged with defaults.
- `SettingsService.update(values: Record<string, unknown>, actor)` → validates known keys and types, upserts, returns `getAll()`.
- `GET /settings`, `PATCH /settings` (Admin only).

- [ ] **Step 1: Failing tests**
  - `getAll` returns every definition with its default when nothing is stored, and the stored value when present.
  - `update` rejects an unknown key and a wrong type (`workdayHours: "eight"`).
  - `update` upserts with `updatedById` and returns merged values.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.

---

### Task 5: Announcements

**Files:** Create `packages/api/src/announcements/announcements.service.ts`, `announcements.controller.ts`, `announcements.module.ts`; test `announcements.service.spec.ts`; modify `notifications/notification.controller.ts` and `notification.service.ts` (remove the old broadcast) and `app.module.ts`.

**Interfaces:**
- `AnnouncementsService.create(data, currentUser)`, `findAll(currentUser)`, `update(id, data, currentUser)`, `remove(id, currentUser)`.
- `GET/POST /announcements`, `PATCH/DELETE /announcements/:id`.

- [ ] **Step 1: Failing tests**
  - Admin create with `audience: "EMPLOYEES"` notifies every active Employee with dedupe `ANNOUNCEMENT:<id>:<userId>`.
  - Sub-Admin create forces `audience: "TEAM"` and notifies only managed ids.
  - `findAll` as an Employee returns only published, non-expired announcements for their audience (future/expired excluded).
  - `update`/`remove` by a non-author non-Admin → `ForbiddenException`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement; reuse `NotificationService.notifyUsers`; remove the old `POST /notifications/announcements` route and `announce()` method.
- [ ] **Step 4:** Run `npx jest src/announcements src/notifications --silent` → PASS.

---

### Task 6: Frontend API client

**Files:** Modify `packages/web/src/lib/api.ts`.

- [ ] Add `profileApi`, `settingsApi`, `auditApi`, `announcementsApi` with their types.
- [ ] `npx tsc` → clean.

---

### Task 7: Settings page

**Files:** Modify `packages/web/src/pages/SettingsPage.tsx`.

- [ ] Profile card: details, avatar URL + preview, notification preference toggles, save.
- [ ] Account information card (role, created at, last login).
- [ ] Admin card (role-gated): organization, user management, notifications, reporting, system preferences, save.
- [ ] `npx tsc` → clean.

---

### Task 8: Announcements page

**Files:** Create `packages/web/src/pages/AnnouncementsPage.tsx`; modify `App.tsx`, `Sidebar.tsx`.

- [ ] List with priority badges and publish/expiry dates.
- [ ] Manager form (title, description, audience, priority, publish/expiry), edit/delete for authors.
- [ ] Add `/announcements` route and sidebar entry (all roles).
- [ ] `npx tsc` → clean.

---

### Task 9: Audit logs page and Team page

**Files:** Create `packages/web/src/pages/AuditLogsPage.tsx`, `packages/web/src/pages/TeamPage.tsx`; modify `App.tsx`, `Sidebar.tsx`.

- [ ] Audit page (Admin): filters, paginated table, expandable before/after JSON.
- [ ] Team page: scoped user list with roles and managers (fixes the broken `/team` link).
- [ ] Routes + sidebar (Audit Logs Admin-only).
- [ ] `npx tsc` → clean.

---

### Task 10: Final integration verification

- [ ] Route audit: every sidebar href resolves (list them in the ledger).
- [ ] `cd packages/api; npx jest --silent` → all suites pass.
- [ ] `cd packages/api; npx tsc --noEmit -p tsconfig.json` → clean.
- [ ] `cd packages/web; npx tsc` → clean.
- [ ] `cd packages/web; npx vite build` → succeeds.
- [ ] Update the design doc's verification notes.
