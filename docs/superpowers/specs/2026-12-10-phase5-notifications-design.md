# ERP Personnel — PHASE 5 Design: Real-Time Notifications and Browser Push

**Date:** 2026-12-10
**Status:** Approved
**Stack:** TypeScript monorepo, React (Vite) + NestJS + PostgreSQL + Prisma

---

## 1. Intent and why

Users must learn about work that concerns them without refreshing: tasks assigned or completed, blockers, daily reports, reviews, comments, manager changes, and announcements. Notifications are delivered in-app in real time and, when the user opts in, as browser push notifications that can arrive while the ERP tab is closed.

---

## 2. Current state (audit)

- `Notification` (id, type, title, content, read, createdAt, userId) is persisted by `NotificationService`, which also sends best-effort email.
- `NotificationController` exposes list, unread count, and mark-as-read only.
- Task blockers and daily reports already create notifications; tasks, comments, manager changes, and announcements do not.
- No realtime channel, no push subscription storage, no service worker. The bell in `TopNav` is static.
- Auth is cookie-session based (`session_token`), so same-origin SSE carries credentials automatically.
- No Tasks page is routed in the web app, so task notifications have no destination yet.

---

## 3. Goals, non-goals, anti-goals

### Goals
- Realtime in-app notifications (SSE) with polling fallback.
- Browser push via the Web Push API, service worker, and VAPID.
- Every required event generates notifications with role-based recipients and duplicate prevention.
- Bell with unread count, category-filtered dropdown, history page, mark read / mark all read, click-to-open.
- Notifications persist, so offline users see them later.

### Non-goals
- Multi-region or multi-instance fan-out (the SSE bus is in-process; horizontal scaling would need Postgres LISTEN/NOTIFY or Redis).
- Native mobile push.
- Rich notification preferences per user (only browser-push opt-in).

### Anti-goals
- Permission prompt on page load.
- Duplicate notifications for the same event/recipient.
- Notifying users about their own actions.
- Losing a notification because push delivery failed.

---

## 4. Constraints

- TDD for backend behavior; backend-enforced permissions.
- No new runtime dependency except `web-push` (push encryption/VAPID is not hand-rollable safely).
- Push is always best-effort; persistence happens first.
- Graceful degradation when push is unsupported/denied or VAPID keys are unset.

---

## 5. Approaches considered

| Decision | Options | Chosen | Why |
|---|---|---|---|
| Realtime transport | WebSocket gateway vs SSE | **SSE** | One-way server→client is all we need; works with the existing cookie guard; no new gateway dependency; EventSource auto-reconnects. |
| Cross-instance fan-out | In-memory bus vs Postgres LISTEN/NOTIFY vs Redis | **In-memory bus** | Single API instance today; documented scaling path. |
| Push library | Hand-rolled VAPID/encryption vs `web-push` | **`web-push`** | Encryption is security-critical; the standard library handles it. |
| Subscription storage | Prisma table vs JSON on User | **`PushSubscription` table** | One user has many devices; endpoint is unique and individually revocable. |
| Dedupe | App-level check vs unique DB key | **Nullable unique `dedupeKey`** | Correct under races; Postgres allows many NULLs. |
| Click target | `link` string vs resource columns | **`link` string** | The frontend owns routing; the API stores a path. |
| Categories | Enum vs string | **String constant** | Forward-compatible, no migration for a new category. |

---

## 6. The how (decisions)

### 6.1 Prisma schema

Extend `Notification`:
- `category String @default("SYSTEM")` — `TASK | REPORT | BLOCKER | ANNOUNCEMENT | ACCOUNT | SYSTEM`
- `link String?` — frontend path, e.g. `/tasks/<id>` or `/daily-reports/manager?report=<id>`
- `dedupeKey String? @unique`

New `PushSubscription`:
- id, userId (FK, cascade), endpoint `@unique`, p256dh, auth, userAgent?, createdAt, updatedAt
- `@@index([userId])`

### 6.2 Realtime (SSE)

- `NotificationEventsService`: in-memory `Map<userId, Set<Subscriber>>`; `subscribe(userId)` returns an Observable with teardown; `publish(userId, event)`.
- `GET /notifications/stream` (`@Sse`) guarded by `AuthGuard`: emits an initial `unread` event, then notification events, plus a 25s heartbeat. EventSource reconnects automatically; the client also polls every 30s if SSE is unavailable.
- Mark-read actions publish a fresh `unread` count so all of a user's tabs stay in sync.

### 6.3 Notification creation pipeline

`NotificationService.createNotification(input)`:
1. Persist with category/link/dedupeKey. On `P2002` for `dedupeKey`, return `null` (duplicate suppressed).
2. Publish the notification to SSE.
3. Send push to the user's subscriptions (best-effort).
4. Send email (best-effort, existing behavior).

`NotificationService` also exposes recipient helpers:
- `getReportRecipients(employeeId)` → reporting manager, sub-admin, all active Admins, minus the employee.
- `getTaskRecipients(...)` → assignee, creator, assignee's manager as appropriate.

All recipient lists are de-duplicated with a `Set`, and the actor is excluded.

### 6.4 Event matrix

| Event | Trigger location | Recipients | Dedupe key |
|---|---|---|---|
| Task assigned | `tasks.service.create/createExtended` | assignee; Sub-Admin of assignee when an Admin created it | none (each assignment is meaningful) |
| Task reassigned | `tasks.service.update` (new `assigneeId` support) | new assignee, previous assignee | none |
| Task completed | `tasks.service.update/updateStatus` | creator + assignee's manager (not actor) | `TASK_COMPLETED:<taskId>` |
| Task blocked | `task-blocker.service.blockTask` | manager + assignee (existing, extended) | none |
| Blocker resolved | `task-blocker.service.resolveBlocker` | assignee (existing) | none |
| Deadline approaching | hourly `NotificationSchedulerService` | assignee + manager | `TASK_DUE:<taskId>:<YYYY-MM-DD>` |
| New comment | `task-comment.service.createComment` | assignee + creator (not author) | `TASK_COMMENT:<commentId>` |
| Daily report submitted | `daily-reports.service.submitReport` | reporting manager + sub-admin + Admins | `REPORT_SUBMITTED:<reportId>:<submittedAt>` |
| Daily report reviewed | `daily-reports.service.reviewReport` | report owner | `REPORT_REVIEWED:<reviewId>` |
| Clarification requested | `daily-reports.service.reviewReport` | report owner | `REPORT_CLARIFY:<reviewId>` |
| Reporting manager changed | `users.service.updateUser` | employee + new manager | none |
| Announcement | `POST /notifications/announcements` (Admin) | all active users | `ANNOUNCEMENT:<generated id>` |

### 6.5 Browser push

- VAPID keys from `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`; when absent, push is disabled and logged (in-app still works).
- Endpoints: `GET /notifications/push/public-key`, `POST /notifications/push/subscribe`, `DELETE /notifications/push/subscribe`.
- `PushService.sendToUser` sends `{ title, body, url, tag, category }` JSON; 404/410 responses delete the subscription, 429/5xx retry once.
- `packages/web/public/sw.js` handles `push` (showNotification) and `notificationclick` (focus/navigate or openWindow).
- The client asks permission only after the user clicks “Enable browser notifications” in the bell dropdown, with a short explanation. Denied permission shows guidance instead of prompting again.

### 6.6 Frontend

- `NotificationsProvider` (context) owns the list, unread count, SSE connection, polling fallback, and mark-read actions.
- `NotificationsBell` in `TopNav`: unread badge, dropdown with category tabs, mark all read, item click → mark read + navigate to `link`, opt-in button.
- `NotificationsPage` at `/notifications`: paginated history with category filter.
- `TaskDetailsPage` at `/tasks/:id` (and a minimal `/tasks` list) so task notification links open a real resource.
- Manager reports page opens the detail modal from `?report=<id>`.

---

## 7. Verification

- Unit tests: dedupe suppression, recipient de-duplication/actor exclusion, mark-all-read, push subscription upsert/unsubscribe, 410 cleanup, deadline dedupe key.
- `npx tsc --noEmit` (API), `npx jest` (API), `npx tsc` + `npx vite build` (web).
- Manual check: two sessions, submit a report in one, see the bell update in the other; enable push and receive a notification with the tab closed.

**Results (2026-12-10):**
- `npx jest --silent` (API): 13 suites, 124 tests passed.
- `npx tsc --noEmit -p tsconfig.json` (API): clean.
- `npx tsc` (web): clean.
- `npx vite build` (web): succeeds (900 kB bundle; code-splitting noted as a future improvement).
- VAPID keys generated into local `.env`; `.env.example` keeps placeholders.

---

**Left to the builder:** VAPID key generation for local `.env`, exact UI styling, and the minimal Tasks page shape.
