# ERP Personnel — PHASE 7 Design: Reports, Analytics and Excel Export

**Date:** 2026-12-10
**Status:** Approved (user delegated the open decision: "what should be good?")
**Stack:** TypeScript monorepo, React (Vite) + NestJS + PostgreSQL + Prisma

---

## 1. Intent and why

Admin, Sub-Admins, and Employees need trustworthy answers from the system's own data: what the organization/team/person has completed, what is pending or blocked, who is overdue or overloaded, whether daily reports are being filed, and how work is trending over time. Managers also need to take that data out of the app as formatted Excel files for offline review.

---

## 2. Current state (audit)

- `DashboardService` already computes role dashboards (counts, employee progress, upcoming deadlines) but has no date ranges, no trends, no exports.
- `TasksService`/`DailyReportsService` already enforce organizational scope and support status/priority/date filters.
- `DailyReportsService.exportReports` emits CSV only.
- The sidebar links to `/reports` for Admin/Sub-Admin, but no page or route exists.
- `recharts` is already a web dependency; no Excel library is installed.

---

## 3. Goals, non-goals, anti-goals

### Goals
- Admin: organization task report, employee-wise and Sub-Admin-wise reports, completed vs pending, blocked, reporting compliance, completion trends, overdue.
- Sub-Admin: team-only versions plus daily reporting history and upcoming deadlines.
- Employee: personal completed/pending/blocked tasks, daily work history, work timeline.
- Excel (`.xlsx`) exports: employee records, task records, daily reports, blocked tasks, team progress, date-wise summaries — with proper headers, date formats, filters, worksheet names, consistent styling, and role permissions.
- Analytics charts from real data: task distribution, completion trends, employee workload, priority distribution, daily-report submission trends.
- Large exports stay memory-bounded.

### Non-goals
- A BI warehouse, scheduled/emailed reports, or PDF output.
- Cross-organization or multi-tenant reporting.
- Fancy spreadsheet formulas/pivot tables.

### Anti-goals
- Employee sees another employee's report or export row.
- Sub-Admin exports a non-team employee.
- Analytics built from hardcoded or demo data.
- Password hashes, session tokens, or reset tokens in any export.
- Raw task counts presented as a productivity score.

---

## 4. Constraints

- TDD for backend behavior; every scope rule enforced on the backend.
- Real application data only.
- Streaming Excel writer; batched DB reads; explicit row cap.
- `exceljs` is the only new runtime dependency.
- The repo is not a Git repository: skip commit steps; each task ends with a green test run.

---

## 5. Approaches considered

| Decision | Options | Chosen | Why |
|---|---|---|---|
| Excel generation | exceljs streaming vs SheetJS vs CSV/SpreadsheetML | **exceljs streaming** | True `.xlsx`, named sheets, styles, date cells, bounded memory. |
| Module shape | Extend dashboard vs new `reports` module | **New `reports` module** | Reporting has its own aggregation, analytics, and export surface; dashboards stay focused. |
| Overview shape | One payload per role vs three shapes | **One `ReportOverview` shape, role-scoped** | The UI renders the same sections conditionally; one tested code path. |
| Analytics source | Separate queries vs derive from overview | **Derive from the overview** | Same numbers on every tab; no duplicated scope logic. |
| Export transport | JSON `{data}` vs streamed file | **Streamed file response** (`@Res`) | Large exports never buffer in memory or hit JSON limits. |
| Export permissions | One rule for all types | **Per-type capability** | Employee records and team progress are manager data; task/report/blocker exports are self-scoped for employees. |

---

## 6. The how (decisions)

### 6.1 Scope resolution (backend)

Identical rules to tasks/calendar:
- Employee → only self (`assigneeId = me`), foreign `assigneeId` ignored.
- Sub-Admin → managed `userId`s (`EmployeeProfile.subAdminId = me`); foreign `assigneeId`/`subAdminId` → 403.
- Admin → all; optional `assigneeId`/`subAdminId` narrow it.

### 6.2 API surface (`packages/api/src/reports`)

- `GET /reports/overview?startDate&endDate&assigneeId&subAdminId&status&priority`
  - Scope: Employee = me; Sub-Admin = team; Admin = org (team when `subAdminId` is given).
  - Returns `ReportOverview`:
    - `range`, `summary { totalTasks, completed, pending, inProgress, blocked, overdue, completionRate }`
    - `byStatus[]`, `byPriority[]`
    - `employees[] { userId, email, assigned, completed, pending, blocked, overdue, effortHours, reportsSubmitted, reportsDraft, complianceRate }`
    - `subAdmins[]` (Admin only) `{ subAdminId, email, teamSize, tasks, completed, blocked, reportsSubmitted }`
    - `blockedTasks[]`, `overdueTasks[]`
    - `completionTrend[] { date, completed, created }`, `reportTrend[] { date, submitted, draft }`
    - `reportingHistory[]` (managers), `upcomingDeadlines[]` (managers)
- `GET /reports/analytics?...` → `{ taskDistribution, completionTrends, employeeWorkload, priorityDistribution, reportSubmissionTrends, contextNote }` derived from the same overview.
- `GET /reports/export?type=...&...filters` → streamed `.xlsx` (`Content-Disposition` attachment).

Export types and permissions:

| Type | Worksheet | Admin | Sub-Admin | Employee |
|---|---|---|---|---|
| `employees` | Employees | all | team | 403 |
| `tasks` | Tasks | all | team | own |
| `daily-reports` | Daily Reports | all | team | own |
| `blocked-tasks` | Blocked Tasks | all | team | own |
| `team-progress` | Team Progress | all | team | 403 |
| `date-summaries` | Date Summary | all | team | own |

Filters: `startDate`, `endDate`, `assigneeId`, `subAdminId`, `status`, `priority`.

### 6.3 Excel writer (`export.service.ts`)

- `ExcelJS.stream.xlsx.WorkbookWriter({ stream, useStyles: true })`, one workbook per request.
- Header row: bold, filled background, frozen (`views: [{ state: "frozen", ySplit: 1 }]`), auto-ish column widths.
- Dates written as real `Date` cells with `numFmt` (`yyyy-mm-dd` or `yyyy-mm-dd hh:mm`), never locale strings.
- Worksheets named exactly as in the table above.
- Data fetched in batches of `EXPORT_BATCH_SIZE = 500` with a `EXPORT_MAX_ROWS = 50000` cap; each row is committed immediately.
- Employee records never select `passwordHash`.
- Filename: `erp-<type>-<YYYY-MM-DD>.xlsx`.

### 6.4 Analytics and the productivity caveat

Charts (recharts): task distribution (bar), completion trends (line, completed vs created), employee workload (stacked bar: open tasks / blocked), priority distribution (pie), daily-report submission trends (line). The analytics payload carries `contextNote` and the UI prints: *"Counts show activity, not productivity. Compare with priority, effort, and blocked time."* Employee rows always show context columns (priority mix, effort hours, blocked count).

### 6.5 Frontend (`packages/web/src/pages/ReportsPage.tsx`)

- Route `/reports` for **all roles**; sidebar entry opened to employees.
- Tabs: Overview, Analytics, Exports.
- Overview: summary cards, employee table (managers), Sub-Admin table (Admin), blocked/overdue lists, reporting history and upcoming deadlines (managers), daily-work timeline (employee).
- Analytics: the five charts plus the caveat note.
- Exports: filter bar + one button per permitted type; downloads via `reportsApi.download(type, filters)` (fetch blob → object URL → anchor click).
- Loading, error, and empty states; responsive grids.

---

## 7. Verification

- API unit tests: scope per role (incl. 403 for foreign filters), summary counts, employee compliance, trend aggregation, analytics mapping, export worksheet names/headers/date cells, forbidden export types, batching loop, no password hash.
- `npx jest --silent` (API), `npx tsc --noEmit -p tsconfig.json` (API), `npx tsc` + `npx vite build` (web).

**Results (2026-12-10):**
- `npx jest --silent` (API): 17 suites, 169 tests passed (18 in `reports.service.spec.ts` / `export.service.spec.ts`).
- `npx tsc --noEmit -p tsconfig.json` (API): clean.
- `npx tsc` (web): clean.
- `npx vite build` (web): succeeds (bundle-size advisory only).

---

## 8. Acceptance criteria mapping

| Criterion | Verification |
|---|---|
| Analytics reflect actual data | Aggregations read from Prisma; no literals |
| Role-based report access | Scope tests per role + 403 tests |
| Excel exports accurate and filtered | Export tests load the workbook and assert rows |
| Unauthorized exports prevented | Per-type permission tests |
| Large exports efficient | Streaming writer + batched reads + row cap |

**Left to the builder:** exact chart colors, column widths, and the export row cap (50,000) as a constant.
