# Phase 4 — Daily Work Reporting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the Daily Work Reporting module so employees can draft/submit daily reports, managers can review them, and Admin/Sub-Admins get scoped dashboards and history.

**Architecture:** NestJS API (`packages/api`) with Prisma/PostgreSQL, React (Vite) web app (`packages/web`). Reports live in `DailyReport`; every review action is appended to `ReportReview` so submitted history is never overwritten. Organizational scope comes from `EmployeeProfile.subAdminId` / `reportingManagerId`.

**Tech Stack:** TypeScript, NestJS 11, Prisma 6, Jest, React 18, React Router 7, Tailwind, Vitest/Vite.

**Spec:** `docs/superpowers/specs/2026-12-10-phase4-daily-reporting-design.md`

## Global Constraints

- TDD: failing test first, then implementation.
- Backend-enforced permissions on every endpoint; never trust a query param for scope.
- Submitted reports are never silently overwritten; review actions are append-only in `ReportReview`.
- `ReportReview.action` ∈ `SUBMITTED | REVIEWED | CLARIFICATION_REQUESTED`.
- Keep the existing API envelope/interceptor, `@Auth(...)` decorator, and CSV export shape.
- The repo is not a Git repository: skip commit steps; each task ends with a green test run.
- No new runtime dependencies.

## Review Focus

- An Employee passing `?userId=<someone else>` to `GET /daily-reports` must get 403/empty, never another employee's reports.
- A Sub-Admin must never see or review an employee outside their team (`subAdminId` or `reportingManagerId`).
- Two drafts for the same employee+date racing must return 409, not a 500 unique-constraint error.
- A report awaiting clarification must be editable/resubmittable by its owner, while a normally submitted/reviewed one must not.
- Dashboard queries must not reference non-existent Prisma fields (`user.count({ where: { userId } })`).

---

### Task 1: Backend workflow core (module wiring, draft, update, submit, detail)

**Files:**
- Modify: `packages/api/src/daily-reports/daily-reports.module.ts`
- Modify: `packages/api/src/daily-reports/daily-reports.service.ts`
- Test: `packages/api/src/daily-reports/daily-reports.service.spec.ts`

**Interfaces:**
- Consumes: `PrismaService`, `NotificationService`, `EmployeeProfile { userId, subAdminId, reportingManagerId }`.
- Produces:
  - `createDraft(data: CreateDraftInput, currentUser: CurrentUser): Promise<DailyReport>`
  - `updateDraft(reportId: string, data: CreateDraftInput, currentUser: CurrentUser): Promise<DailyReport>`
  - `submitReport(reportId: string, currentUser: CurrentUser): Promise<DailyReport>`
  - `getReportById(reportId: string, currentUser: CurrentUser): Promise<DailyReport & { reviews: ReportReview[] }>`
  - `private canManageReport(reportUserId: string, currentUser: CurrentUser): Promise<boolean>`

- [ ] **Step 1: Import `NotificationModule` in `DailyReportsModule`**

`imports: [PrismaModule, NotificationModule]`. This fixes the runtime DI failure (`NotificationService` is injected by the service).

- [ ] **Step 2: Write failing tests**

Add to the spec:
- `createDraft` maps Prisma `P2002` to `ConflictException` (`rejects.toThrow("already exists for this date")`).
- `updateDraft` rejects a non-owner (`"cannot edit this report"`), updates the owner's DRAFT, and allows editing when the latest review action is `CLARIFICATION_REQUESTED`.
- `submitReport` allows resubmission when the report is `SUBMITTED` and the latest `ReportReview` action is `CLARIFICATION_REQUESTED`; it creates a new `SUBMITTED` review row.
- `getReportById` includes `reviews`, rejects an unrelated Sub-Admin, and allows the owner, Admin, and in-scope Sub-Admin.

Mock `dailyReport.findUnique` with `reviews: [{ action: "CLARIFICATION_REQUESTED" }]` for the resubmission case.

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx jest src/daily-reports --silent`
Expected: FAIL (methods missing / wrong behavior).

- [ ] **Step 4: Implement**

- Normalize dates: `private normalizeReportDate(input?: string | Date): Date` → local midnight from `YYYY-MM-DD` (`new Date(y, m-1, d)`), default today.
- `createDraft`: keep find-first upsert behavior; wrap the create in `try/catch` for `err.code === "P2002"` → `throw new ConflictException("A report already exists for this date")`.
- `updateDraft`: load report; owner only; allow when `status === DRAFT` OR latest review action is `CLARIFICATION_REQUESTED`; update the six text fields + attachments.
- `submitReport`: load report with `reviews` ordered newest-first; allow `DRAFT`, or `SUBMITTED` whose latest review action is `CLARIFICATION_REQUESTED`; otherwise `BadRequestException("already submitted")`; transaction updates status/submittedAt and creates `ReportReview { action: SUBMITTED }`; notify `reportingManagerId`.
- `canManageReport`: `ADMIN` → true; `SUB_ADMIN` → profile has `subAdminId === user.id || reportingManagerId === user.id`; `EMPLOYEE` → report owner only.
- `getReportById`: include `user`, `reviewedBy`, `reviews` (with reviewer, `orderBy createdAt desc`); authorize owner or `canManageReport`; else `ForbiddenException`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx jest src/daily-reports --silent`
Expected: PASS.

---

### Task 2: Backend scoping, list/search/export filters

**Files:**
- Modify: `packages/api/src/daily-reports/daily-reports.service.ts`
- Test: `packages/api/src/daily-reports/daily-reports.service.spec.ts`

**Interfaces:**
- Consumes: Task 1 methods.
- Produces: `ReportFilters { userId?, userIds?, subAdminId?, status?, startDate?, endDate?, reportDate?, search?, page?, limit? }` and `findAll(currentUser, filters)` / `exportReports(currentUser, filters)`.

- [ ] **Step 1: Write failing tests**
- Employee requesting `userId: "emp-2"` → `ForbiddenException`.
- Sub-Admin requesting `userId` outside their team → `ForbiddenException`; inside team → where uses that id.
- Admin `subAdminId: "sub-1"` → `employeeProfile.findMany({ where: { subAdminId: "sub-1" } })` then `userId: { in: [...] }`.
- `search: "login"` → where has `OR` containing `tasksWorkedOn: { contains: "login", mode: "insensitive" }` and `user: { email: { contains: "login", mode: "insensitive" } }`.
- `reportDate: "2026-12-10"` → `reportDate: { gte, lt }` for that day.
- `exportReports` passes filters through to `findAll`.

- [ ] **Step 2: Run tests to verify they fail** → `npx jest src/daily-reports --silent`

- [ ] **Step 3: Implement**
- Build `scope` first: Employee `{ userId: currentUser.id }`; Sub-Admin `{ userId: { in: managedIds } }`; Admin `{}`.
- If `filters.userId`: Employee must equal self, Sub-Admin must be in managed ids, else `ForbiddenException("You cannot view this employee's reports")`; then set `where.userId`.
- `filters.userIds`: intersect with scope (Admin: as given; Sub-Admin: only managed; Employee: only self).
- `filters.subAdminId`: Admin resolves `employeeProfile.findMany({ where: { subAdminId } })` → `userId in`; Sub-Admin only if it equals their id, else 403.
- `status`, date range (day-normalized), `reportDate` day window, `search` OR across the six text fields plus `user.email`.
- Keep pagination and `include: { user, reviewedBy }`.
- `exportReports(currentUser, filters)` → `findAll(currentUser, { ...filters, page: 1, limit: 10000 })`.

- [ ] **Step 4: Run tests to verify they pass**

---

### Task 3: Backend manager dashboard statistics

**Files:**
- Modify: `packages/api/src/daily-reports/daily-reports.service.ts`
- Test: `packages/api/src/daily-reports/daily-reports.service.spec.ts`

**Interfaces:**
- Produces `getDashboardStats(currentUser): Promise<{ submittedToday, pendingReports, totalEmployees, employeesWithoutReport, reportsByStatus, recentSubmissions, employeeStatuses, todaySummary, blockedReports }>`
  - `employeeStatuses: { userId, email, status: "SUBMITTED" | "REVIEWED" | "DRAFT" | "MISSING", reportId?, submittedAt? }[]`
  - `todaySummary: { completed, inProgress, blockers }` (counts of today's submitted reports with non-empty fields)
  - `blockedReports: { id, employee, blockers }[]`

- [ ] **Step 1: Write failing tests**
- Sub-Admin path: `user.count` is called with `where.id = { in: [...] }` (never `where.userId`).
- `employeesWithoutReport` queries active employees whose `dailyReports.none` has today's date and status in `[SUBMITTED, REVIEWED]`.
- `employeeStatuses` contains one entry per scoped active employee, `MISSING` when no report today, `DRAFT` for a draft, `SUBMITTED` for a submitted one.
- `todaySummary.blockers` equals the number of today's submitted reports whose `blockers` is non-empty.
- Admin scope does not filter by user.

- [ ] **Step 2: Run tests to verify they fail** → `npx jest src/daily-reports --silent`

- [ ] **Step 3: Implement**
- Resolve `employeeIds`: Admin → active EMPLOYEE ids; Sub-Admin → managed ids; Employee → `[currentUser.id]`.
- `totalEmployees = user.count({ where: { role: EMPLOYEE, isActive: true, id: { in: employeeIds } } })`.
- `submittedToday = dailyReport.count({ where: { userId: { in: employeeIds }, reportDate: today, status: { in: [SUBMITTED, REVIEWED] } } })`.
- `pendingReports = dailyReport.count({ where: { userId: { in: employeeIds }, reportDate: today, status: DRAFT } })`.
- `employeesWithoutReport = user.count({ where: { id: { in: employeeIds }, isActive: true, dailyReports: { none: { reportDate: today, status: { in: [SUBMITTED, REVIEWED] } } } } })`.
- `reportsByStatus = dailyReport.groupBy({ by: ["status"], where: { userId: { in: employeeIds }, reportDate: today }, _count: true })`.
- Fetch today's reports once (`include user`) and derive `recentSubmissions`, `employeeStatuses`, `todaySummary`, `blockedReports` in memory.
- Employee role: keep the same shape so the employee daily report page can show today's status.

- [ ] **Step 4: Run tests to verify they pass**

---

### Task 4: Backend controller routes and validation

**Files:**
- Modify: `packages/api/src/daily-reports/daily-reports.controller.ts`

**Interfaces:**
- Produces routes (static routes declared before `:id`): `GET /daily-reports`, `GET /daily-reports/dashboard`, `GET /daily-reports/export`, `GET /daily-reports/:id`, `POST /daily-reports`, `PATCH /daily-reports/:id`, `POST /daily-reports/:id/submit`, `POST /daily-reports/:id/review`.

- [ ] **Step 1: Update controller**
- `list`: pass all filters (numbers coerced for page/limit).
- `export`: accept the same query filters.
- Add `@Get(":id") getOne(@Param("id") id, @CurrentUser() user)`.
- Add `@Patch(":id") update(@Param("id") id, @Body() body, @CurrentUser() user)` using `createDraftSchema`.
- `reviewSchema.action` = `z.enum([DailyReportStatus.REVIEWED, "CLARIFICATION_REQUESTED"])`.
- Remove the unused `submitSchema`/`UseGuards`/`AuthGuard` imports that the file no longer needs.

- [ ] **Step 2: Verify compile + tests**

Run: `npx tsc --noEmit -p tsconfig.json` (api) and `npx jest --silent`.
Expected: clean compile, all tests pass.

---

### Task 5: Frontend API client + employee submission form

**Files:**
- Modify: `packages/web/src/lib/api.ts`
- Modify: `packages/web/src/pages/DailyReportPage.tsx`

**Interfaces:**
- `dailyReportsApi.list(params)` gains `startDate`, `endDate`, `subAdminId`, `search`.
- `dailyReportsApi.export(params?)` forwards filters.
- `DailyReportPage` uses `dailyReportsApi.get` / `.update` / `.submit`.

- [ ] **Step 1: Write/adjust API client**
- Add the missing query params; delete the unused `remove` method (no backend route).

- [ ] **Step 2: Fix `DailyReportPage`**
- Load today's report (`list({ userId, reportDate: today, limit: 1 })`): if `DRAFT` prefill the form and remember `draftId`; if `SUBMITTED`/`REVIEWED` show a "already submitted today" banner with review status and disable editing (unless clarification requested).
- `handleSaveDraft` → create when no id, else `update(id, payload)`.
- `handleSubmit` → save, then `submit(reportId)` using the returned id (no list round-trip).
- Add a "Supporting links" repeater (label + URL); store as `attachments: [{ type: "link", name, url }]`.
- Keep the manager redirect, but move it after hooks or keep it role-stable.

- [ ] **Step 3: Verify** → `npx tsc` (web) passes.

---

### Task 6: Frontend manager dashboard with review workflow

**Files:**
- Rewrite: `packages/web/src/pages/DailyReportsManagerPage.tsx`
- Create: `packages/web/src/components/reports/ReportDetailsModal.tsx`

**Interfaces:**
- `ReportDetailsModal` props: `{ reportId: string | null; open: boolean; onClose: () => void; onReviewed: () => void }`; loads `dailyReportsApi.get(id)`, renders all fields + review history, and posts `dailyReportsApi.review(id, { action, comment })`.

- [ ] **Step 1: Rewrite manager page (remove `@ts-nocheck`, fix `lucide-react` import)**
- Data: `dailyReportsApi.dashboard()` + `dailyReportsApi.list({ limit: 100 })`.
- Stat cards: submitted today, pending drafts, team members, not submitted, plus today summary (completed / in progress / blockers).
- Employee-wise status list from `employeeStatuses` with colored badges.
- Recent submissions list; missing-reports list; reports table with employee/status filters and a View button opening the modal.
- Row actions open the modal; after review, refresh both calls.
- Loading skeleton, error state, empty state.

- [ ] **Step 2: Implement `ReportDetailsModal`**
- Fields: employee, date, status, tasks, completed, in progress, pending, blockers, planned, links, submitted/reviewed metadata.
- Review form (managers only): comment textarea + "Mark Reviewed" and "Request Clarification" buttons (clarification requires a comment).
- Review history timeline from `reviews` (action, reviewer email, comment, date).
- Toast on success/failure.

- [ ] **Step 3: Verify** → `npx tsc` passes.

---

### Task 7: Frontend history page, navigation, and export

**Files:**
- Rewrite: `packages/web/src/pages/ReportsHistoryPage.tsx`
- Modify: `packages/web/src/components/layout/Sidebar.tsx`

- [ ] **Step 1: Rewrite history page (remove `@ts-nocheck`, fix import)**
- Filters sent to the API: employee (`userId` select from `usersApi.list({ role: "EMPLOYEE" })`), Sub-Admin (`subAdminId` select, Admin only), date range (`startDate`/`endDate`), status, search; debounce search or apply on "Apply".
- Table with pagination (`page`, `limit: 20`, show `total`).
- "View" opens `ReportDetailsModal`.
- Export button calls `dailyReportsApi.export(filters)`.

- [ ] **Step 2: Navigation**
- Add to `NAV_ITEMS`: `Daily Report` → `/daily-report` (all roles), `Team Reports` → `/daily-reports/manager` (ADMIN, SUB_ADMIN), `Reporting History` → `/reports/history` (ADMIN, SUB_ADMIN).

- [ ] **Step 3: Verify** → `npx tsc` passes.

---

### Task 8: Full verification

- [ ] `cd packages/api; npx jest --silent` → all suites pass.
- [ ] `cd packages/api; npx tsc --noEmit -p tsconfig.json` → clean.
- [ ] `cd packages/web; npx tsc` → clean.
- [ ] `cd packages/web; npx vite build` → build succeeds.
- [ ] Update the checklist in the design doc (`docs/superpowers/specs/2026-12-10-phase4-daily-reporting-design.md`) to checked.
