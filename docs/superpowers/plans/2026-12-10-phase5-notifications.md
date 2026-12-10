# Phase 5 — Real-Time Notifications and Browser Push Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver realtime in-app notifications (SSE), persistent notification history, role-based recipients, and Web Push browser notifications with a service worker.

**Architecture:** NestJS `notifications` module owns persistence, an in-memory SSE event bus, push subscriptions, and the Web Push sender. Feature services (tasks, comments, blockers, daily reports, users) call `NotificationService`; the React app consumes an SSE stream through a notifications context and renders a bell, dropdown, and history page.

**Tech Stack:** TypeScript, NestJS 11, Prisma 6, PostgreSQL, Jest, React 18, Vite, `web-push`.

**Spec:** `docs/superpowers/specs/2026-12-10-phase5-notifications-design.md`

## Global Constraints

- Push and email are best-effort; the notification row is persisted first.
- Every recipient list is de-duplicated and excludes the actor.
- Duplicate suppression uses the nullable unique `dedupeKey`; `P2002` means “already sent”.
- Permission for browser push is requested only from a user click.
- No secrets committed: VAPID keys live in `.env` (git-ignored); `.env.example` gets placeholders.
- The repo is not a Git repository: skip commit steps; each task ends with a green test/build run.
- `web-push` is the only new runtime dependency.

## Review Focus

- Offline recipient: notification must still be in the list/history when they reconnect.
- Actor: never notified about their own action.
- Duplicate event (deadline scan run twice, double submit): exactly one notification.
- Expired push subscription: deleted on 404/410, other subscriptions untouched.
- Unauthorized push/subscription access: a user can only manage their own subscriptions and read their own notifications.
- SSE disconnect: heartbeat keeps the connection alive; client reconnects and falls back to polling.

---

### Task 1: Schema, shared constants, config, and dependency

**Files:**
- Modify: `prisma/schema.prisma`
- Modify: `packages/shared/src/index.ts`
- Modify: `packages/api/src/config/configuration.ts`
- Modify: `.env.example`, `.env`
- Modify: `packages/api/package.json` (via `npm install web-push`)

**Interfaces:**
- `NotificationCategory = { TASK, REPORT, BLOCKER, ANNOUNCEMENT, ACCOUNT, SYSTEM }`
- `Notification` gains `category: string`, `link: string | null`, `dedupeKey: string | null` (unique).
- `PushSubscription { id, userId, endpoint @unique, p256dh, auth, userAgent?, createdAt, updatedAt }`.

- [ ] **Step 1:** Add the Prisma fields/model and `npm install web-push` (+ `@types/web-push` dev).
- [ ] **Step 2:** Run `npx prisma generate`; confirm the generated client exposes `pushSubscription`.
- [ ] **Step 3:** Add VAPID config to `configuration.ts` and `.env.example`; generate local VAPID keys into `.env` with `npx web-push generate-vapid-keys`.
- [ ] **Step 4:** Add the category constants to `@erp/shared`.
- [ ] **Step 5:** Run `npx tsc --noEmit` in `packages/api` (expected: existing errors only if any) and the existing Jest suite (expected: PASS).

---

### Task 2: SSE event bus and notification pipeline

**Files:**
- Create: `packages/api/src/notifications/notification-events.service.ts`
- Modify: `packages/api/src/notifications/notification.service.ts`
- Modify: `packages/api/src/notifications/notification.service.spec.ts`

**Interfaces:**
- `NotificationEventsService.subscribe(userId: string): Observable<MessageEvent>`
- `NotificationEventsService.publish(userId: string, event: MessageEvent): void`
- `NotificationEventsService.publishUnread(userId: string, count: number): void`
- `NotificationService.createNotification(input: CreateNotificationInput): Promise<Notification | null>`
- `NotificationService.markAllAsRead(userId): Promise<{ count: number }>`
- `NotificationService.getReportRecipients(employeeId): Promise<string[]>`

- [ ] **Step 1: Write failing tests**
  - Duplicate `dedupeKey` (`P2002`) returns `null` and does not publish/push.
  - Successful creation publishes an SSE event and calls push.
  - `getReportRecipients` returns manager + sub-admin + admins, unique, excluding the employee.
  - `markAllAsRead` updates only unread rows for that user and publishes the new count.
- [ ] **Step 2:** Run `npx jest src/notifications --silent` → FAIL.
- [ ] **Step 3:** Implement the event bus (RxJS `Subject` per user, teardown removes the subscriber) and extend the service. Keep email best-effort. Inject `PushService` and `NotificationEventsService`; update the spec constructor mocks.
- [ ] **Step 4:** Re-run → PASS, then run the full suite.

---

### Task 3: Push subscription service

**Files:**
- Create: `packages/api/src/notifications/push.service.ts`
- Create: `packages/api/src/notifications/push.service.spec.ts`

**Interfaces:**
- `PushService.getPublicKey(): string | null`
- `PushService.subscribe(userId, dto: { endpoint; keys: { p256dh; auth } }, userAgent?): Promise<PushSubscription>`
- `PushService.unsubscribe(userId, endpoint): Promise<{ removed: boolean }>`
- `PushService.sendToUser(userId, payload: { title; body; url?; tag?; category? }): Promise<{ sent: number; removed: number }>`

- [ ] **Step 1: Failing tests**
  - `subscribe` upserts by endpoint (same endpoint re-subscribed for the same user updates keys, no duplicate).
  - `unsubscribe` deletes only a subscription owned by that user.
  - `sendToUser` deletes a subscription when `webpush.sendNotification` rejects with `statusCode: 410`; other subscriptions still receive.
  - `sendToUser` retries once on `statusCode: 500`.
  - No VAPID keys → `sendToUser` resolves `{ sent: 0, removed: 0 }` and logs.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement with `web-push`; configure VAPID lazily; mock `web-push` in the spec.
- [ ] **Step 4:** Run → PASS.

---

### Task 4: Notification controller (SSE, read-all, push, announcements)

**Files:**
- Modify: `packages/api/src/notifications/notification.controller.ts`
- Modify: `packages/api/src/notifications/notification.module.ts`

**Interfaces:**
- `GET /notifications?category=&page=&limit=`
- `GET /notifications/unread-count`
- `GET /notifications/stream` (`@Sse`)
- `PATCH /notifications/:id/read`
- `PATCH /notifications/read-all`
- `GET /notifications/push/public-key`
- `POST /notifications/push/subscribe` (body `{ endpoint, keys: { p256dh, auth } }`)
- `DELETE /notifications/push/subscribe` (body `{ endpoint }`)
- `POST /notifications/announcements` (Admin; body `{ title, content, link? }`)

- [ ] **Step 1:** Implement routes; static paths (`stream`, `unread-count`, `read-all`, `push/...`) before `:id`.
- [ ] **Step 2:** The SSE handler returns `merge(initialUnread$, events.subscribe(user.id), heartbeat$)`, guarded by `AuthGuard`.
- [ ] **Step 3:** Announcements dispatch to every active user with a generated dedupe key.
- [ ] **Step 4:** `npx tsc --noEmit` and the full suite → PASS.

---

### Task 5: Wire feature events

**Files:**
- Modify: `packages/api/src/tasks/tasks.service.ts` (+ spec)
- Modify: `packages/api/src/tasks/task-comment.service.ts` (+ spec)
- Modify: `packages/api/src/tasks/task-blocker.service.ts` (+ spec)
- Modify: `packages/api/src/daily-reports/daily-reports.service.ts` (+ spec)
- Modify: `packages/api/src/users/users.service.ts` (+ spec)
- Modify: `packages/api/src/users/users.module.ts`
- Modify: `packages/api/src/tasks/tasks.module.ts` (comment service provider)

**Interfaces:** all call `NotificationService.createNotification` with `category`, `link`, and (where listed) `dedupeKey` per the design's event matrix.

- [ ] **Step 1: Failing tests per event** (one test each, mocking the notification service):
  - task create → assignee notified; Admin creator also notifies the assignee's Sub-Admin.
  - task update `assigneeId` → old and new assignee notified.
  - task completed → creator notified, actor excluded.
  - comment → assignee and creator notified, author excluded.
  - report submit → manager, sub-admin, and Admin notified, duplicates removed.
  - manager change → employee and new manager notified.
- [ ] **Step 2:** Run each spec → FAIL.
- [ ] **Step 3:** Implement; inject `NotificationService` where missing; update constructors and existing tests' mocks.
- [ ] **Step 4:** Full suite → PASS.

---

### Task 6: Deadline scheduler

**Files:**
- Create: `packages/api/src/notifications/notification-scheduler.service.ts`
- Create: `packages/api/src/notifications/notification-scheduler.service.spec.ts`

**Interfaces:**
- `NotificationSchedulerService.checkApproachingDeadlines(now?: Date): Promise<{ notified: number; skipped: number }>`
- Runs hourly from `onModuleInit` (cleared in `onModuleDestroy`), and via `POST /notifications/deadline-check` (Admin) for manual runs.

- [ ] **Step 1: Failing tests:** tasks due within 24h and not completed get one notification per assignee/manager with key `TASK_DUE:<taskId>:<YYYY-MM-DD>`; a second run with the same day creates none (dedupe); completed tasks are skipped.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement with `setInterval(...).unref()` and dedupe keys; the interval itself is not exercised in tests.
- [ ] **Step 4:** Run → PASS.

---

### Task 7: Frontend notifications state, bell, and history page

**Files:**
- Modify: `packages/web/src/lib/api.ts`
- Create: `packages/web/src/contexts/NotificationsContext.tsx`
- Create: `packages/web/src/components/notifications/NotificationsBell.tsx`
- Create: `packages/web/src/pages/NotificationsPage.tsx`
- Modify: `packages/web/src/components/layout/TopNav.tsx`
- Modify: `packages/web/src/main.tsx`
- Modify: `packages/web/src/App.tsx`
- Modify: `packages/web/src/components/layout/Sidebar.tsx`

**Interfaces:**
- `notificationsApi = { list, unreadCount, markRead, markAllRead, streamUrl, publicKey, subscribePush, unsubscribePush, announce }`
- `useNotifications(): { notifications, unreadCount, loading, refresh, markRead, markAllRead, pushState, enablePush }`

- [ ] **Step 1:** Add the API client methods and types.
- [ ] **Step 2:** Implement the provider: initial fetch, `EventSource` on `streamUrl`, exponential reconnect, 30s polling fallback when `EventSource` errors, and cleanup on logout.
- [ ] **Step 3:** Bell dropdown: unread badge, category tabs (All/Task/Report/Blocker/Announcement), mark all read, per-item mark read + `navigate(link)`, "Enable browser notifications" explained button.
- [ ] **Step 4:** `/notifications` history page with pagination and category filter; add nav entries.
- [ ] **Step 5:** `npx tsc` → clean.

---

### Task 8: Service worker and push opt-in

**Files:**
- Create: `packages/web/public/sw.js`
- Create: `packages/web/src/lib/push.ts`
- Modify: `packages/web/src/main.tsx`

**Interfaces:**
- `registerServiceWorker(): Promise<ServiceWorkerRegistration | null>`
- `enablePushNotifications(): Promise<"enabled" | "denied" | "unsupported">`
- `disablePushNotifications(): Promise<void>`

- [ ] **Step 1:** Service worker: `push` → `showNotification` with `{ title, body, url, tag }`; `notificationclick` → focus an existing client and navigate, else `openWindow`.
- [ ] **Step 2:** `push.ts`: feature detection, `Notification.requestPermission()` only from the click handler, base64url → `Uint8Array`, subscribe through `serviceWorker.ready`, POST the subscription; unsubscribe deletes it server-side and locally.
- [ ] **Step 3:** Register the worker from `main.tsx` (guarded by `import.meta.env.PROD` or localhost support).
- [ ] **Step 4:** `npx tsc` + `npx vite build` → PASS.

---

### Task 9: Task pages and report deep-link

**Files:**
- Create: `packages/web/src/pages/TasksPage.tsx`
- Create: `packages/web/src/pages/TaskDetailsPage.tsx`
- Modify: `packages/web/src/App.tsx`
- Modify: `packages/web/src/pages/DailyReportsManagerPage.tsx`

- [ ] **Step 1:** `TasksPage` lists `tasksApi.list()` with status/priority filters and links to details.
- [ ] **Step 2:** `TaskDetailsPage` (`/tasks/:id`) shows task fields, comments, blockers, and activity via `tasksApi.get(id)`.
- [ ] **Step 3:** Manager reports page reads `?report=<id>` and opens the detail modal.
- [ ] **Step 4:** `npx tsc` + `npx vite build` → PASS.

---

### Task 10: Full verification

- [ ] `cd packages/api; npx jest --silent` → all suites pass.
- [ ] `cd packages/api; npx tsc --noEmit -p tsconfig.json` → clean.
- [ ] `cd packages/web; npx tsc` → clean.
- [ ] `cd packages/web; npx vite build` → succeeds.
- [ ] Update the design doc's verification notes.
