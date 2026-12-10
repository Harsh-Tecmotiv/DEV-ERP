# Phase 6 — Calendar and Work Planning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver role-scoped calendar views (month/week/day/upcoming), workload and overlap analysis, and date rescheduling with deadline notifications.

**Architecture:** A new NestJS `calendar` module builds a read model over `Task` and `DailyReport` with the same organizational scope rules as the tasks module, and delegates rescheduling to the existing `TasksService.update`, which gains `startDate` support and a deadline-change notification. The React app renders one `/calendar` route with hand-built Tailwind views and a details/reschedule modal.

**Tech Stack:** TypeScript, NestJS 11, Prisma 6, Jest, React 18, React Router 7, Tailwind, Vitest/Vite.

**Spec:** `docs/superpowers/specs/2026-12-10-phase6-calendar-design.md`

## Global Constraints

- TDD: failing test first, then implementation.
- Backend-enforced permissions on every endpoint; never trust a query param for scope.
- No new runtime dependencies (no calendar or date library).
- Keep the existing API envelope/interceptor, `@Auth(...)` decorator, and the `{ tasks, total }`-style response conventions.
- The repo is not a Git repository: skip commit steps; each task ends with a green test run.
- Dates are normalized to local midnight (`new Date(y, m - 1, d)`), matching daily reports.

## Review Focus

- Employee passes `?assigneeId=<someone else>` → must still see only their own calendar, never another employee's tasks.
- Sub-Admin passes a non-team `assigneeId` or a foreign `subAdminId` → 403, not an empty 200.
- Timezone: a task due `2026-12-10T00:00:00` must appear on Dec 10, not Dec 9/11, at any local offset.
- A range with no records → empty entries, not an error; a task spanning the range boundary still appears.
- Deadline change by the assignee themselves must not notify them; a manager's change must.

---

### Task 1: Shared schema + task scheduling core (startDate, deadline notification)

**Files:**
- Modify: `packages/shared/src/index.ts` (`updateTaskSchema`)
- Modify: `packages/api/src/tasks/tasks.service.ts`
- Test: `packages/api/src/tasks/tasks.service.spec.ts`

**Interfaces:**
- Consumes: `NotificationService.createNotification(input: { userId, type, title, content, category?, link?, dedupeKey? })`.
- Produces:
  - `updateTaskSchema` gains `startDate: z.string().datetime().optional().nullable()`.
  - `UpdateTaskInput` gains `startDate?: string | null`.
  - `TasksService.update` persists `startDate` and notifies the assignee when `dueDate` changes.

- [ ] **Step 1: Write failing tests**

```ts
it("persists startDate changes", async () => {
  prisma.task.findUnique.mockResolvedValue({ id: "t1", assigneeId: "emp-1", createdById: "admin-1", status: "TODO" });
  prisma.task.update.mockResolvedValue({ id: "t1", assignee: { id: "emp-1", email: "e@x" } });
  await service.update("t1", { startDate: "2026-12-01T00:00:00.000Z" }, adminUser);
  expect(prisma.task.update).toHaveBeenCalledWith(
    expect.objectContaining({ data: expect.objectContaining({ startDate: new Date("2026-12-01T00:00:00.000Z") }) }),
  );
});

it("notifies the assignee when the deadline changes", async () => {
  // old dueDate 2026-12-05, new 2026-12-10, actor is the manager
  await service.update("t1", { dueDate: "2026-12-10T00:00:00.000Z" }, subAdminUser);
  expect(notificationService.createNotification).toHaveBeenCalledWith(
    expect.objectContaining({ userId: "emp-1", type: "TASK_DEADLINE_CHANGED", category: "TASK", link: "/tasks/t1" }),
  );
});

it("does not notify the assignee about their own deadline change", async () => {
  // actor === assignee
  await service.update("t1", { dueDate: "2026-12-10T00:00:00.000Z" }, employeeUser);
  expect(notificationService.createNotification).not.toHaveBeenCalledWith(
    expect.objectContaining({ type: "TASK_DEADLINE_CHANGED" }),
  );
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest src/tasks/tasks.service.spec.ts --silent`
Expected: FAIL (`startDate` not persisted, no deadline notification).

- [ ] **Step 3: Implement**

- `updateTaskSchema`: add `startDate: z.string().datetime().optional().nullable()`.
- `UpdateTaskInput` interface: add `startDate?: string | null`.
- In `prisma.task.update` data: `...(data.startDate !== undefined && { startDate: data.startDate ? new Date(data.startDate) : null })`.
- After the update, before `return updated`:

```ts
const deadlineChanged =
  data.dueDate !== undefined &&
  (task.dueDate?.toISOString() ?? null) !== (updated.dueDate?.toISOString() ?? null);
if (deadlineChanged && updated.assigneeId !== currentUser.id) {
  await this.notificationService.createNotification({
    userId: updated.assigneeId,
    type: "TASK_DEADLINE_CHANGED",
    category: NotificationCategory.TASK,
    title: "Task deadline updated",
    content: `${updated.taskIdentifier} "${updated.title}" is now due ${updated.dueDate ? updated.dueDate.toISOString().slice(0, 10) : "unscheduled"}`,
    link: `/tasks/${updated.id}`,
  });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest src/tasks --silent`
Expected: PASS.

---

### Task 2: Calendar module + read model (range, scope, entries, upcoming, summary)

**Files:**
- Create: `packages/api/src/calendar/calendar.service.ts`
- Create: `packages/api/src/calendar/calendar.module.ts`
- Test: `packages/api/src/calendar/calendar.service.spec.ts`

**Interfaces:**
- Consumes: `PrismaService`, `CurrentUser { id, email, role, isActive }`, `Role`.
- Produces:
  - `CalendarView = "month" | "week" | "day"`
  - `CalendarFilters { view?; date?; startDate?; endDate?; assigneeId?; subAdminId?; status?; priority? }`
  - `CalendarEntry = { kind: "TASK" | "PLANNED_WORK" | "REPORT_REMINDER"; id: string; title: string; date: string; start?: string | null; due?: string | null; completedAt?: string | null; status?: string | null; priority?: string | null; assignee?: { id: string; email: string } | null; taskIdentifier?: string | null; reportId?: string | null; href: string; overdue?: boolean }`
  - `CalendarService.getCalendar(currentUser: CurrentUser, filters: CalendarFilters = {}): Promise<{ range: { start: string; end: string }; entries: CalendarEntry[]; upcoming: CalendarEntry[]; summary: { totalTasks: number; completed: number; overdue: number; dueToday: number } }>`
  - `CalendarService.normalizeDate(input?: string | Date): Date` (also used by workload).

- [ ] **Step 1: Write failing tests**

```ts
it("expands a month anchor to the full month", async () => {
  const result = await service.getCalendar(adminUser, { view: "month", date: "2026-12-10" });
  const { gte, lt } = prisma.task.findMany.mock.calls[0][0].where.OR[0].dueDate;
  expect(gte).toEqual(new Date(2026, 11, 1));
  expect(lt).toEqual(new Date(2027, 0, 1));
});

it("ignores a foreign assigneeId for an Employee", async () => {
  await service.getCalendar(employeeUser, { assigneeId: "emp-2" });
  expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toBe(employeeUser.id);
});

it("throws ForbiddenException when a Sub-Admin filters a non-team employee", async () => {
  prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);
  await expect(service.getCalendar(subAdminUser, { assigneeId: "emp-9" })).rejects.toThrow(ForbiddenException);
});

it("resolves an Admin subAdminId filter to that team's user ids", async () => {
  prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }, { userId: "emp-2" }]);
  await service.getCalendar(adminUser, { subAdminId: "sub-1" });
  expect(prisma.employeeProfile.findMany).toHaveBeenCalledWith({ where: { subAdminId: "sub-1" }, select: { userId: true } });
  expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toEqual({ in: ["emp-1", "emp-2"] });
});

it("maps tasks to TASK entries with overdue flag", async () => {
  // dueDate yesterday, status TODO
  expect(entries).toContainEqual(expect.objectContaining({ kind: "TASK", href: "/tasks/t1", overdue: true }));
});

it("adds PLANNED_WORK and REPORT_REMINDER entries", async () => {
  // dailyReport.findMany returns plannedWork; user.findMany returns an active employee with no report
  expect(entries.map((e) => e.kind)).toEqual(expect.arrayContaining(["PLANNED_WORK", "REPORT_REMINDER"]));
});

it("returns the next due tasks as upcoming", async () => {
  expect(result.upcoming).toHaveLength(2);
  expect(result.upcoming[0].due <= result.upcoming[1].due).toBe(true);
});

it("summarizes counts", async () => {
  expect(result.summary).toEqual({ totalTasks: 3, completed: 1, overdue: 1, dueToday: 1 });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx jest src/calendar --silent`
Expected: FAIL (module/methods missing).

- [ ] **Step 3: Implement**

- `normalizeDate`: `YYYY-MM-DD` string → `new Date(y, m - 1, d)`; Date → local midnight; undefined → today.
- `resolveRange(filters)`: explicit start/end win (end inclusive → exclusive +1 day); otherwise month (`1st` to next month), week (Monday-based), or day window.
- `resolveScope(currentUser, filters)`:
  - Employee: `where.assigneeId = currentUser.id` (ignore any other assigneeId).
  - Sub-Admin: `managedIds = employeeProfile.findMany({ where: { subAdminId: currentUser.id }, select: { userId } })`; if `filters.assigneeId` not in managedIds → `ForbiddenException("You cannot view this employee's calendar")`; if `filters.subAdminId && filters.subAdminId !== currentUser.id` → `ForbiddenException`; `where.assigneeId = { in: [filters.assigneeId] }` or `{ in: managedIds }`.
  - Admin: `{}`; if `subAdminId` → resolve to `assigneeId: { in: ids }`; if `assigneeId` → set it.
  - Apply `status`, `priority` to the task where.
- Task query: `where: { ...scope, OR: [{ startDate: { gte, lt } }, { dueDate: { gte, lt } }, { completedAt: { gte, lt } }, { AND: [{ startDate: { lt: end } }, { dueDate: { gte: start } }] }] }`, include assignee.
- Planned work: `dailyReport.findMany({ where: { reportDate: { gte, lt }, plannedWork: { not: null }, userId: in scope ids (or current user) }, include user })`; skip empty strings.
- Reminders: `user.findMany({ where: { isActive: true, ...(scope ids) , dailyReports: { none: { reportDate: dayWindow, status: { in: [SUBMITTED, REVIEWED] } } } } })`.
- Upcoming: `task.findMany({ where: { ...scope, dueDate: { gt: end }, status: { not: COMPLETED } }, orderBy: dueDate asc, take: 10 })`.
- Sort entries by date, then kind, then title.
- `calendar.module.ts`: `imports: [PrismaModule]`, `providers: [CalendarService]`, `exports: [CalendarService]`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest src/calendar --silent`
Expected: PASS.

---

### Task 3: Workload and overlap analysis

**Files:**
- Modify: `packages/api/src/calendar/calendar.service.ts`
- Test: `packages/api/src/calendar/calendar.service.spec.ts`

**Interfaces:**
- Produces: `CalendarService.getWorkload(currentUser, filters: { startDate?; endDate?; subAdminId?; assigneeId? } = {}): Promise<{ range: { start: string; end: string }; employees: Array<{ userId: string; email: string; openTasks: number; effortHours: number; peakDay: { date: string; taskCount: number; effortHours: number } | null; overloaded: boolean; overlapping: Array<{ taskIds: [string, string]; titles: [string, string] }> }> }>`
- Constants: `OVERLOAD_HOURS = 8`, `OVERLOAD_TASK_COUNT = 5`.

- [ ] **Step 1: Write failing tests**

```ts
it("flags a day as overloaded above 8 effort hours or 5 tasks", async () => {
  // 3 open tasks due same day, estimatedEffort 4 each → 12h
  expect(result.employees[0].overloaded).toBe(true);
  expect(result.employees[0].peakDay).toEqual(expect.objectContaining({ effortHours: 12, taskCount: 3 }));
});

it("detects overlapping assignments for the same employee", async () => {
  // task A 12-01..12-05, task B 12-04..12-08
  expect(result.employees[0].overlapping).toEqual([
    { taskIds: ["a", "b"], titles: ["A", "B"] },
  ]);
});

it("scopes workload to a Sub-Admin's team", async () => {
  await service.getWorkload(subAdminUser);
  expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toEqual({ in: ["emp-1"] });
});

it("returns only the current employee's workload for an Employee", async () => {
  await service.getWorkload(employeeUser, { assigneeId: "emp-2" });
  expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toBe(employeeUser.id);
});
```

- [ ] **Step 2: Run tests to verify they fail** → `npx jest src/calendar --silent`

- [ ] **Step 3: Implement**

- Scope reuses `resolveScope`; fetch users (`user.findMany` for the scoped ids with `email`) and open tasks (`status: { not: COMPLETED }`) intersecting the range.
- Group tasks per employee; for each task, iterate days from `startDate ?? dueDate` to `dueDate ?? startDate` (clamped to range) adding `estimatedEffort` (Number) and 1 task count per day.
- `peakDay` = day with the highest `effortHours` (tie: highest taskCount).
- `overloaded` = any day with `effortHours > 8` or `taskCount > 5`.
- Overlap pairs: for each unordered pair of the employee's tasks, if `max(startA, startB) <= min(dueA, dueB)` push `{ taskIds, titles }`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx jest src/calendar --silent`
Expected: PASS.

---

### Task 4: Controller routes and module wiring

**Files:**
- Create: `packages/api/src/calendar/calendar.controller.ts`
- Modify: `packages/api/src/calendar/calendar.module.ts`
- Modify: `packages/api/src/app.module.ts`

**Interfaces:**
- Consumes: `CalendarService.getCalendar/getWorkload`, `TasksService.update`.
- Produces routes: `GET /calendar`, `GET /calendar/workload`, `PATCH /calendar/tasks/:id/schedule`.

- [ ] **Step 1: Implement the controller**

```ts
@Controller("calendar")
export class CalendarController {
  constructor(
    private readonly calendarService: CalendarService,
    private readonly tasksService: TasksService,
  ) {}

  @Get()
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  list(@CurrentUser() user: any, @Query() query: any) { /* pass typed filters */ }

  @Get("workload")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  workload(@CurrentUser() user: any, @Query() query: any) { /* ... */ }

  @Patch("tasks/:id/schedule")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  schedule(@Param("id") id: string, @Body() body: any, @CurrentUser() user: any) {
    const parsed = z.object({
      startDate: z.string().datetime().optional().nullable(),
      dueDate: z.string().datetime().optional().nullable(),
    }).refine((v) => v.startDate !== undefined || v.dueDate !== undefined, { message: "Nothing to update" }).parse(body);
    return this.tasksService.update(id, parsed, user);
  }
}
```

- Static route `workload` must be declared before any `:id`-style route (it is a different path segment, but keep the convention).
- Also validate `startDate <= dueDate` inside `CalendarService` or the controller: if both are provided and start > due → `BadRequestException("startDate must be before dueDate")`.
- `calendar.module.ts`: `imports: [PrismaModule, TasksModule]`, controllers `[CalendarController]`, providers `[CalendarService]`, exports `[CalendarService]`.
- `app.module.ts`: add `CalendarModule` to imports.

- [ ] **Step 2: Verify compile + tests**

Run: `npx tsc --noEmit -p tsconfig.json` and `npx jest --silent` (in `packages/api`).
Expected: clean compile, all tests pass.

---

### Task 5: Frontend API client + date helpers

**Files:**
- Modify: `packages/web/src/lib/api.ts`
- Create: `packages/web/src/lib/calendar.ts`

**Interfaces:**
- Produces:
  - `CalendarEntry`, `CalendarFilters`, `CalendarResponse`, `WorkloadResponse` interfaces in `api.ts`.
  - `calendarApi = { list(params?), workload(params?), schedule(taskId, data) }`.
  - Helpers in `calendar.ts`: `toDateKey(d: Date): string` (`YYYY-MM-DD`), `startOfMonth`, `addMonths`, `startOfWeek` (Monday), `addDays`, `monthGrid(anchor): Date[]` (42 cells), `formatDayLabel`, `isSameDay`.

- [ ] **Step 1:** Add `calendarQuery(params)` building the query string, mirroring `reportQuery`.
- [ ] **Step 2:** `list` → `request<CalendarResponse>(`${API_BASE}/calendar?${qs}`)`; `workload` → `request<WorkloadResponse>`; `schedule` → `PATCH /calendar/tasks/:id/schedule`.
- [ ] **Step 3:** Implement the date helpers (pure functions, native `Date`).
- [ ] **Step 4: Verify** → `npx tsc` (web) passes.

---

### Task 6: Calendar page shell + month/week/day views + upcoming list

**Files:**
- Create: `packages/web/src/pages/CalendarPage.tsx`
- Create: `packages/web/src/components/calendar/CalendarMonth.tsx`
- Create: `packages/web/src/components/calendar/CalendarWeek.tsx`
- Create: `packages/web/src/components/calendar/CalendarDay.tsx`
- Create: `packages/web/src/components/calendar/UpcomingTasks.tsx`

**Interfaces:**
- `CalendarMonth` props: `{ anchor: Date; entries: CalendarEntry[]; onSelect: (entry: CalendarEntry) => void; onSelectDay: (day: Date) => void }`.
- `CalendarWeek` props: `{ anchor: Date; entries: CalendarEntry[]; onSelect }`.
- `CalendarDay` props: `{ anchor: Date; entries: CalendarEntry[]; onSelect }`.
- `UpcomingTasks` props: `{ entries: CalendarEntry[]; onSelect }`.
- `CalendarPage` holds `view`, `anchor`, `data`, `loading`, `error`; calls `calendarApi.list({ view, date: toDateKey(anchor), ...filters })`.

- [ ] **Step 1:** Build the page header with view switcher (Month/Week/Day) and prev/today/next navigation.
- [ ] **Step 2:** Month grid (42 cells via `monthGrid`), each cell listing up to 3 entries with a "+N more" button; clicking a day switches to day view.
- [ ] **Step 3:** Week and Day views listing every entry with a badge per kind (`TASK` / `PLANNED_WORK` / `REPORT_REMINDER`) and status color.
- [ ] **Step 4:** Upcoming panel from `data.upcoming`.
- [ ] **Step 5:** Loading skeleton, error state with retry, empty state.
- [ ] **Step 6: Verify** → `npx tsc` (web) passes.

---

### Task 7: Filters, workload panel, entry modal with reschedule

**Files:**
- Create: `packages/web/src/components/calendar/CalendarFilters.tsx`
- Create: `packages/web/src/components/calendar/WorkloadPanel.tsx`
- Create: `packages/web/src/components/calendar/CalendarEntryModal.tsx`
- Modify: `packages/web/src/pages/CalendarPage.tsx`

**Interfaces:**
- `CalendarFilters` props: `{ role: Role; filters: CalendarFiltersState; onChange: (next) => void }`; employee select (`usersApi.list({ role: "EMPLOYEE", limit: 100 })`), Sub-Admin select (Admin only), status, priority, start/end date.
- `WorkloadPanel` props: `{ data: WorkloadResponse | null; loading: boolean }`; overload badge when `overloaded`; overlap count per employee.
- `CalendarEntryModal` props: `{ entry: CalendarEntry | null; open: boolean; canSchedule: boolean; onClose: () => void; onSaved: () => void }`; shows task fields; date inputs for start/due when `canSchedule`; calls `calendarApi.schedule` and refreshes.

- [ ] **Step 1:** Implement filters and pass them into the page's fetch (Admin sees both selects; Sub-Admin sees employee only; Employee sees none).
- [ ] **Step 2:** Implement the workload panel (fetch `calendarApi.workload` with the same date range; show for Sub-Admin/Admin, and for Employee show their own summary).
- [ ] **Step 3:** Implement the entry modal: task metadata, link to `/tasks/:id`, and for `canSchedule` (ADMIN/SUB_ADMIN) start/due date inputs + Save; show inline error from the API.
- [ ] **Step 4:** Refresh calendar + workload after a successful save.
- [ ] **Step 5: Verify** → `npx tsc` (web) passes.

---

### Task 8: Route wiring and full verification

**Files:**
- Modify: `packages/web/src/App.tsx`

- [ ] **Step 1:** Add `<Route path="calendar" element={<CalendarPage />} />` inside the protected layout (all roles; sidebar already links it).
- [ ] **Step 2:** Full verification:

- [ ] `cd packages/api; npx jest --silent` → all suites pass.
- [ ] `cd packages/api; npx tsc --noEmit -p tsconfig.json` → clean.
- [ ] `cd packages/web; npx tsc` → clean.
- [ ] `cd packages/web; npx vite build` → build succeeds.
- [ ] Update the checklist/verification notes in `docs/superpowers/specs/2026-12-10-phase6-calendar-design.md`.
