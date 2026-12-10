# ERP Personnel — PHASE 6 Design: Calendar and Work Planning

**Date:** 2026-12-10
**Status:** Approved (user delegated the open decision: "what is best for our system, go for it")
**Stack:** TypeScript monorepo, React (Vite) + NestJS + PostgreSQL + Prisma

---

## 1. Intent and why

Employees and managers need to see, at a glance, what work is planned for each day: task start dates, deadlines, completed work, planned work from daily reports, and whether a daily report is still missing. Managers also need to spot overlapping assignments and overloaded employees, and to reschedule work while making sure the affected employee is told.

---

## 2. Current state (audit)

- `Task` already stores `startDate`, `dueDate`, `completedAt`, `status`, `priority`, `estimatedEffort`, `assigneeId`.
- `TasksService.findAll` already enforces organizational scope: Employee = own tasks, Sub-Admin = team (`EmployeeProfile.subAdminId`), Admin = all; it also filters by status/priority/assignee.
- The `updateTaskSchema` accepts `dueDate` but **not** `startDate`; changing `dueDate` sends no notification (only reassignment and completion do).
- The sidebar already links to `/calendar`, but no route or page exists. The Sub-Admin dashboard shows a "Team Calendar" placeholder.
- No calendar library is installed; the web app has no date utility dependency.

---

## 3. Goals, non-goals, anti-goals

### Goals
- Month, week, and day views plus an upcoming-tasks list.
- Role-scoped calendars: Employee (own), Sub-Admin (team), Admin (organization) with filters for employee, Sub-Admin, status, priority, and date range.
- Task entries (start, deadline, completed), planned work from daily reports, and a daily-report reminder.
- Reschedule / assign dates with backend permission checks and a notification to the affected employee when a deadline changes.
- Overlap detection and workload/overload indicators for managers.
- Responsive UI with loading, empty, and error states.

### Non-goals
- A separate calendar-event/milestone entity (a `CalendarEvent` model is a documented future extension; this phase derives everything from real data).
- External calendar sync (Google/Outlook/ICS).
- Drag-and-drop rescheduling (reschedule is an explicit form action).

### Anti-goals
- Employee sees another employee's tasks.
- Sub-Admin sees a non-team employee.
- Calendar shows fabricated or dummy entries.
- A deadline change silently updates the task with no notification.
- Frontend-only permission checks.

---

## 4. Constraints

- TDD for backend behavior; permissions enforced on the backend.
- Reuse the existing scope rules of the tasks module; never trust a query param for scope.
- No new runtime dependencies (calendar is built from `Date` and Tailwind).
- Keep the existing API envelope and `@Auth(...)` decorator.
- The repo is not a Git repository: skip commit steps; each task ends with a green test/build run.

---

## 5. Approaches considered

| Decision | Options | Chosen | Why |
|---|---|---|---|
| Data source | New `CalendarEvent` CRUD vs derive from tasks/reports | **Derive from tasks + daily reports** | Acceptance criteria are task-focused; real data only; no new module to maintain. Events can be added later behind the same entry shape. |
| API placement | Extend `tasks` vs new `calendar` module | **New `calendar` module** | Read-model endpoints (range, upcoming, workload) don't belong in the task CRUD controller; it still reuses `TasksService` for scheduling. |
| Scope logic | Duplicate in calendar vs shared helper | **Duplicate the small scope rule in `CalendarService`, tested** | The rules are ~10 lines; a shared helper would require refactoring a working module. Tests pin both to the same behavior. |
| Rescheduling | New endpoint vs reuse `TasksService.update` | **Reuse `update`** (extended with `startDate` + deadline notification) | One permission check and one notification path; no duplicated authorization. |
| Overload rule | Task count vs effort hours | **Both** | `estimatedEffort` exists but is optional; a day is overloaded at > 8 effort hours or > 5 open tasks due. |
| Frontend calendar | FullCalendar-style dependency vs hand-built | **Hand-built with Tailwind** | No new dependency; full control of responsive layout; the data volume is small. |

---

## 6. The how (decisions)

### 6.1 Backend: `packages/api/src/calendar`

- `calendar.module.ts` imports `PrismaModule`, `NotificationModule`, `TasksModule`.
- `calendar.controller.ts` (`@Controller("calendar")`):
  - `GET /calendar` — query: `view?` (`month|week|day`), `date?` (anchor, default today), `startDate?`, `endDate?`, `assigneeId?`, `subAdminId?`, `status?`, `priority?`. All roles.
  - `GET /calendar/workload` — query: `startDate?`, `endDate?`, `subAdminId?`, `assigneeId?`. All roles (Employee sees own only).
  - `PATCH /calendar/tasks/:id/schedule` — body `{ startDate?: string | null, dueDate?: string | null }`; delegates to `TasksService.update` (Employee is rejected by the existing field restriction).
- `calendar.service.ts`:
  - `getCalendar(currentUser, filters)` → `{ range, entries, upcoming, summary }`.
  - `getWorkload(currentUser, filters)` → `{ range, employees }`.
  - Range: explicit `startDate`/`endDate` win; otherwise the anchor date expands to the month (1st–last), week (Monday–Sunday), or day. Dates are normalized to local midnight (same convention as daily reports).
  - Scope (identical rules to tasks):
    - Employee → `assigneeId = currentUser.id`; a foreign `assigneeId` filter is ignored (always own).
    - Sub-Admin → managed `userId`s from `EmployeeProfile` where `subAdminId = currentUser.id`; `assigneeId` must be one of them, otherwise `ForbiddenException`; `subAdminId` must equal their own id.
    - Admin → all; `subAdminId` resolves to its employees' ids; `assigneeId` filters directly.
  - Entries (only real records):
    - `TASK` for every task whose `startDate`, `dueDate`, or `completedAt` falls in range (or whose `[startDate, dueDate]` span intersects it): `{ kind, id, taskIdentifier, title, start, due, completedAt, status, priority, assignee, href: "/tasks/<id>", overdue }`.
    - `PLANNED_WORK` for daily reports with a non-empty `plannedWork` in range: `{ kind, id: "plan:<reportId>", reportId, title, date, employee, href }`.
    - `REPORT_REMINDER` for each scoped active employee without a submitted/reviewed report on the anchor day: `{ kind, id: "reminder:<userId>:<date>", date, employee }`.
  - `upcoming`: the next 10 tasks with a `dueDate` after range end, ordered by `dueDate`.
  - `summary`: `{ totalTasks, completed, overdue, dueToday }`.
- `tasks.service.ts`:
  - `UpdateTaskInput` gains `startDate`; `update` persists it.
  - When `dueDate` changes and the assignee is not the actor: `NotificationService.createNotification({ category: TASK, type: "TASK_DEADLINE_CHANGED", link: "/tasks/<id>" })`.

### 6.2 Workload and overlaps

For each scoped employee, fetch open tasks (`status != COMPLETED`) intersecting the range. Group by day over `[startDate ?? dueDate, dueDate ?? startDate]`:

- `effortHours` = sum of `estimatedEffort` (default 0).
- `taskCount` = number of tasks due/active that day.
- A day is `overloaded` when `effortHours > 8` or `taskCount > 5`.
- `overlapping` pairs: two open tasks of the same employee whose `[start, due]` ranges intersect (reported once per pair).
- Response per employee: `{ userId, email, openTasks, effortHours, peakDay, overloaded, overlapping }`.

### 6.3 Frontend: `packages/web/src/pages/CalendarPage.tsx`

- One route `/calendar` for all roles (backend scopes the data).
- Header: view switcher (Month / Week / Day), previous / today / next, and a "New date filters" bar.
- Month view: 7-column grid with day cells and up to 3 entries per day plus "+N more"; week view: 7 columns with full entry lists; day view: single-day agenda.
- Upcoming tasks panel beside the calendar.
- Filters (wrapped in a collapsible bar): employee select, Sub-Admin select (Admin only), status, priority, date range.
- Workload panel for Sub-Admin/Admin: per-employee effort, peak day, overload badge, overlap count.
- Entry click opens a modal with task details; Admin/Sub-Admin can edit start/due dates there (`calendarApi.schedule`).
- Responsive: grid collapses to a list on small screens; panels stack.
- Loading skeleton, empty state, and error state with retry.

### 6.4 API client

`calendarApi = { list, workload, schedule }` in `packages/web/src/lib/api.ts`, sharing the existing `request` helper and query-string style.

---

## 7. Verification

- API unit tests: range expansion per view, Employee scope (foreign `assigneeId` ignored), Sub-Admin 403 for a non-team employee, Admin sub-admin filter, status/priority filters, planned-work and reminder entries, upcoming list, summary counts, workload overload and overlap detection, deadline-change notification (actor excluded).
- `npx jest --silent` (API), `npx tsc --noEmit -p tsconfig.json` (API), `npx tsc` + `npx vite build` (web).

**Results (2026-12-10):**
- `npx jest --silent` (API): 15 suites, 151 tests passed (19 of them in `calendar.service.spec.ts`).
- `npx tsc --noEmit -p tsconfig.json` (API): clean.
- `npx tsc` (web): clean.
- `npx vite build` (web): succeeds (bundle-size advisory only).

---

## 8. Acceptance criteria mapping

| Criterion | Verification |
|---|---|
| Calendar reflects actual tasks | Entries are read from `Task`/`DailyReport`; no dummy data |
| Employee visibility restricted | `CalendarService` scope tests (own only) |
| Date changes persist | `PATCH /calendar/tasks/:id/schedule` → `TasksService.update` + test |
| Calendar filters work | Filter tests (status, priority, assignee, sub-admin, date range) |
| Responsive calendar interface | Tailwind breakpoints; `vite build` |

**Left to the builder:** exact calendar cell styling, how many entries fit per month cell, and the overload thresholds (8h / 5 tasks) as constants.
