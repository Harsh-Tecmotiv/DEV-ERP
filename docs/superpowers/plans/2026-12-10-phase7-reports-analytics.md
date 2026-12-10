# Phase 7 — Reports, Analytics and Excel Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver role-scoped reports, real-data analytics, and streaming Excel exports with per-role permissions.

**Architecture:** A new NestJS `reports` module resolves the same organizational scope as tasks/calendar, aggregates `Task`/`DailyReport`/`User` data into one `ReportOverview`, derives analytics from it, and streams `.xlsx` files through `exceljs`'s workbook writer. The React app renders `/reports` with Overview, Analytics, and Exports tabs.

**Tech Stack:** TypeScript, NestJS 11, Prisma 6, Jest, React 18, React Router 7, Tailwind, `recharts`, `exceljs`.

**Spec:** `docs/superpowers/specs/2026-12-10-phase7-reports-analytics-design.md`

## Global Constraints

- TDD: failing test first, then implementation.
- Backend-enforced permissions; never trust a query param for scope.
- Real data only; no dummy analytics.
- `exceljs` is the only new runtime dependency.
- Dates normalized to local midnight; Excel dates are real `Date` cells with `numFmt`.
- The repo is not a Git repository: skip commit steps; each task ends with a green test run.

## Review Focus

- Employee passes `?assigneeId=<someone else>` → still only their own rows.
- Sub-Admin passes a non-team `assigneeId`/`subAdminId` → 403, not empty 200.
- Employee requests `type=employees` or `type=team-progress` → 403.
- Exports never contain `passwordHash`, session tokens, or reset tokens.
- Empty date range → empty report/export, not an error.
- A task due at local midnight lands on the correct day at any timezone.

---

### Task 1: Dependency and shared report constants

**Files:**
- Modify: `packages/api/package.json` (via `npm install exceljs -w @erp/api`)
- Modify: `packages/shared/src/index.ts`

**Interfaces:**
- Produces `ReportExportType` constants `{ EMPLOYEES, TASKS, DAILY_REPORTS, BLOCKED_TASKS, TEAM_PROGRESS, DATE_SUMMARIES }` and a `ReportExportType` union type.

- [ ] **Step 1:** `npm install exceljs -w @erp/api`; confirm `node_modules/exceljs` exists.
- [ ] **Step 2:** Add the constants/type to `@erp/shared`.
- [ ] **Step 3:** `npx tsc --noEmit -p tsconfig.json` (API) → clean.

---

### Task 2: Reports overview service

**Files:**
- Create: `packages/api/src/reports/reports.service.ts`
- Create: `packages/api/src/reports/reports.module.ts`
- Test: `packages/api/src/reports/reports.service.spec.ts`

**Interfaces:**
- `ReportScope = "org" | "team" | "me"`
- `ReportFilters { startDate?; endDate?; assigneeId?; subAdminId?; status?; priority? }`
- `ReportsService.getOverview(currentUser: CurrentUser, scope: ReportScope, filters?: ReportFilters): Promise<ReportOverview>`
- `ReportsService.normalizeDate(input?: string | Date): Date` and `ReportsService.resolveScope(currentUser, filters)` (also used by the export service).

`ReportOverview` fields are exactly those in the design's §6.2.

- [ ] **Step 1: Failing tests** (mock `PrismaService`):

```ts
it("scopes an Employee to themselves and ignores a foreign assigneeId", async () => {
  await service.getOverview(employee, "org", { assigneeId: "emp-2" });
  expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toBe("emp-1");
});

it("throws Forbidden for a Sub-Admin filtering a non-team employee", async () => {
  prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);
  await expect(service.getOverview(subAdmin, "team", { assigneeId: "emp-9" })).rejects.toThrow(ForbiddenException);
});

it("summarizes completed, pending, blocked and overdue tasks", async () => {
  // 4 tasks: COMPLETED, TODO, BLOCKED, TODO overdue
  expect(result.summary).toEqual(expect.objectContaining({ totalTasks: 4, completed: 1, blocked: 1, overdue: 1 }));
  expect(result.summary.completionRate).toBe(25);
});

it("computes per-employee compliance from submitted reports over working days", async () => {
  // 2 employees, 1 week range (5 working days), 5 submitted reports → 50%
  expect(result.employees[0].complianceRate).toBe(50);
});

it("groups a completion trend by day", async () => {
  expect(result.completionTrend).toEqual(expect.arrayContaining([
    expect.objectContaining({ date: "2026-12-02", completed: 1 }),
  ]));
});

it("lists blocked and overdue tasks with context", async () => {
  expect(result.blockedTasks[0]).toEqual(expect.objectContaining({ taskIdentifier: "TASK-0003", reason: "Waiting on API" }));
  expect(result.overdueTasks[0]).toEqual(expect.objectContaining({ priority: "HIGH" }));
});

it("builds sub-admin rollups for the organization scope", async () => {
  expect(result.subAdmins).toEqual([expect.objectContaining({ subAdminId: "sub-1", teamSize: 2 })]);
});
```

- [ ] **Step 2:** Run `npx jest src/reports --silent` → FAIL.
- [ ] **Step 3: Implement**
  - `resolveScope`: same rules as `CalendarService.resolveScope` (Employee self / Sub-Admin team with 403 / Admin all with optional narrowing).
  - `resolveRange`: explicit dates win; default = last 30 days ending today. End inclusive → exclusive +1 day.
  - Fetch scoped tasks (range on `createdAt`, `dueDate`, or `completedAt` OR-span) and reports once, then aggregate in memory: summary, byStatus, byPriority, employees (assigned/completed/pending/blocked/overdue/effort from open tasks), trends (Map keyed by `YYYY-MM-DD`), blocked/overdue lists.
  - `complianceRate` = round(submitted / (teamMembers × working days in range) × 100), capped at 100; `workingDays` = Mon–Fri.
  - `subAdmins`: for Admin, group scoped employees by `EmployeeProfile.subAdminId`.
  - `reportingHistory`: latest 20 reports (managers); `upcomingDeadlines`: next 10 open tasks due after today (managers).
- [ ] **Step 4:** `npx jest src/reports --silent` → PASS.

---

### Task 3: Analytics derived from the overview

**Files:**
- Modify: `packages/api/src/reports/reports.service.ts`
- Test: `packages/api/src/reports/reports.service.spec.ts`

**Interfaces:**
- `getAnalytics(currentUser, scope, filters?): Promise<{ taskDistribution: { name: string; value: number }[]; completionTrends: { date: string; completed: number; created: number }[]; employeeWorkload: { email: string; openTasks: number; effortHours: number; blocked: number }[]; priorityDistribution: { name: string; value: number }[]; reportSubmissionTrends: { date: string; submitted: number; draft: number }[]; contextNote: string }>`

- [ ] **Step 1: Failing test**

```ts
it("derives chart series from the same scoped overview", async () => {
  const result = await service.getAnalytics(admin, "org");
  expect(result.taskDistribution).toEqual(expect.arrayContaining([{ name: "TODO", value: 1 }]));
  expect(result.employeeWorkload[0]).toEqual(expect.objectContaining({ email: "emp@erp.test", openTasks: 2 }));
  expect(result.contextNote).toMatch(/not productivity/i);
});
```

- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement by calling `getOverview` once and mapping (`byStatus` → `taskDistribution`, etc.).
- [ ] **Step 4:** Run → PASS.

---

### Task 4: Excel export service

**Files:**
- Create: `packages/api/src/reports/export.service.ts`
- Test: `packages/api/src/reports/export.service.spec.ts`

**Interfaces:**
- `ExportService.writeExport(type: ReportExportType, currentUser: CurrentUser, filters: ReportFilters, stream: NodeJS.WritableStream): Promise<{ rows: number }>`
- `ExportService.assertCanExport(type, currentUser): void` (throws `ForbiddenException`)
- `ExportService.fetchAll<T>(fetchPage: (skip: number, take: number) => Promise<T[]>, batchSize?: number): Promise<T[]>`
- Constants `EXPORT_BATCH_SIZE = 500`, `EXPORT_MAX_ROWS = 50000`.

- [ ] **Step 1: Failing tests**

```ts
it("writes a Tasks worksheet with styled headers and real date cells", async () => {
  const chunks: Buffer[] = [];
  const stream = new Writable({ write(chunk, _enc, done) { chunks.push(Buffer.from(chunk)); done(); } });
  await service.writeExport("tasks", admin, {}, stream);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.concat(chunks));
  const sheet = workbook.getWorksheet("Tasks")!;
  expect(sheet.getRow(1).getCell(1).value).toBe("Task ID");
  expect(sheet.getRow(1).font?.bold).toBe(true);
  expect(sheet.getRow(2).getCell(6).value).toBeInstanceOf(Date); // due date
});

it("forbids employees from exporting employee records", async () => {
  await expect(service.writeExport("employees", employee, {}, stream)).rejects.toThrow(ForbiddenException);
});

it("scopes a Sub-Admin task export to the team", async () => {
  prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);
  await service.writeExport("tasks", subAdmin, {}, stream);
  expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toEqual({ in: ["emp-1"] });
});

it("never selects password hashes for employee records", async () => {
  await service.writeExport("employees", admin, {}, stream);
  expect(prisma.user.findMany.mock.calls[0][0].select).not.toHaveProperty("passwordHash");
});

it("reads every batch until a short page arrives", async () => {
  const fetchPage = jest.fn()
    .mockResolvedValueOnce(Array.from({ length: 2 }, (_, i) => i))
    .mockResolvedValueOnce([2]);
  const rows = await service.fetchAll(fetchPage, 2);
  expect(rows).toEqual([0, 1, 2]);
  expect(fetchPage).toHaveBeenCalledTimes(2);
});
```

- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3: Implement**
  - `assertCanExport` per the design table.
  - Column definitions per type: `{ header, key, width, numFmt? }`; header row bold + `bgColor` fill + frozen view.
  - Data fetchers use the scoped where clauses; loop with `fetchAll` (skip/take, stop on short page or `EXPORT_MAX_ROWS`).
  - Rows are `commit()`ed as they are written; `await sheet.commit(); await workbook.commit();`.
  - Employee columns: ID, Email, Role, Active, Department, Sub-Admin, Manager, Hire date, Created at.
  - Task columns: Task ID, Title, Status, Priority, Assignee, Created by, Start date, Due date, Completed at, Estimated effort.
  - Daily report columns: Report ID, Employee, Date, Status, Submitted at, Tasks worked on, Completed, In progress, Pending, Blockers, Planned, Review comment.
  - Blocked task columns: Task ID, Title, Assignee, Reason, Blocked since, Resolved.
  - Team progress columns: Employee, Assigned, Completed, Pending, Blocked, Overdue, Reports submitted, Compliance %.
  - Date summary columns: Date, Tasks created, Tasks completed, Reports submitted.
- [ ] **Step 4:** Run → PASS.

---

### Task 5: Controller, module wiring, and route registration

**Files:**
- Create: `packages/api/src/reports/reports.controller.ts`
- Modify: `packages/api/src/reports/reports.module.ts`
- Modify: `packages/api/src/app.module.ts`

**Interfaces:**
- Routes: `GET /reports/overview`, `GET /reports/analytics`, `GET /reports/export?type=`.
- Export handler uses `@Res() res: Response`, sets the xlsx content type and attachment filename, calls `writeExport(type, user, filters, res)`, then `res.end()`.

- [ ] **Step 1:** Implement; `scope` = Employee `me`, Sub-Admin `team`, Admin (`subAdminId` ? `team` : `org`).
- [ ] **Step 2:** Validate `type` with a Zod enum (400 on unknown).
- [ ] **Step 3:** `npx tsc --noEmit -p tsconfig.json` and `npx jest --silent` → clean/pass.

---

### Task 6: Frontend API client and Overview tab

**Files:**
- Modify: `packages/web/src/lib/api.ts`
- Create: `packages/web/src/pages/ReportsPage.tsx`

**Interfaces:**
- `reportsApi = { overview(params?): Promise<ReportOverview>; analytics(params?): Promise<ReportAnalytics>; download(type: string, filters?): Promise<void> }`
- `download` fetches the export URL with credentials, reads the blob, creates an object URL, clicks a temporary anchor with the server filename.

- [ ] **Step 1:** Add types (`ReportOverview`, `ReportAnalytics`, `ReportFilters`, `ReportEmployeeRow`, …) and `reportsApi`.
- [ ] **Step 2:** Overview tab: summary cards (tasks, completed, pending, blocked, overdue, completion rate), employee table (managers), Sub-Admin table (Admin), blocked/overdue lists, reporting history + upcoming deadlines (managers), personal timeline (Employee).
- [ ] **Step 3:** Loading/error/empty states.
- [ ] **Step 4:** `npx tsc` (web) → clean.

---

### Task 7: Analytics tab

**Files:**
- Modify: `packages/web/src/pages/ReportsPage.tsx`

- [ ] **Step 1:** Fetch `reportsApi.analytics` lazily when the tab opens.
- [ ] **Step 2:** `recharts` charts: task distribution (BarChart), completion trends (LineChart completed vs created), employee workload (BarChart open vs blocked), priority distribution (PieChart), report submission trends (LineChart submitted vs draft).
- [ ] **Step 3:** Render the caveat: "Counts show activity, not productivity. Compare with priority, effort, and blocked time."
- [ ] **Step 4:** Responsive containers (`ResponsiveContainer`), empty states per chart.
- [ ] **Step 5:** `npx tsc` → clean.

---

### Task 8: Exports tab

**Files:**
- Modify: `packages/web/src/pages/ReportsPage.tsx`

- [ ] **Step 1:** Filter bar (date range, employee, Sub-Admin, status, priority) shared with Overview.
- [ ] **Step 2:** One export button per permitted type (Employee sees tasks/daily reports/blocked/date summaries; managers additionally see employees/team progress), each calling `reportsApi.download` with the filters; show a per-button loading state and an error toast.
- [ ] **Step 3:** `npx tsc` → clean.

---

### Task 9: Navigation and full verification

**Files:**
- Modify: `packages/web/src/App.tsx`
- Modify: `packages/web/src/components/layout/Sidebar.tsx`

- [ ] **Step 1:** Add `/reports` route (all roles) and open the sidebar's Reports entry to all roles.
- [ ] **Step 2:** Full verification:

- [ ] `cd packages/api; npx jest --silent` → all suites pass.
- [ ] `cd packages/api; npx tsc --noEmit -p tsconfig.json` → clean.
- [ ] `cd packages/web; npx tsc` → clean.
- [ ] `cd packages/web; npx vite build` → succeeds.
- [ ] Update the verification notes in `docs/superpowers/specs/2026-12-10-phase7-reports-analytics-design.md`.
