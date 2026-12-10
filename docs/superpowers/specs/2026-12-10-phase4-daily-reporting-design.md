# ERP Personnel — PHASE 4 Design: Daily Work Reporting System

**Date:** 2026-12-10  
**Status:** Approved  
**Stack:** TypeScript monorepo, React (Vite) + NestJS + PostgreSQL + Prisma

---

## 1. Intent and why

Employees submit daily work reports describing what they worked on, completed, in-progress, pending, blockers, and next-day plans. Managers (Sub-Admin for their team, Admin for all) review reports, add comments, request clarification, and mark reports as reviewed. Report history is preserved (no silent overwrite of submitted reports).

---

## 2. Current state (audit)

The `DailyReport` Prisma model currently only has: id, reportDate, content, hoursWorked, status (DRAFT/SUBMITTED/REVIEWED), submittedAt, userId. It lacks the detailed report fields, review workflow, duplicate prevention, and attachment support required by PHASE 4.

---

## 3. Goals, non-goals, anti-goals

### Goals
- Employees submit daily reports with full field set (date, tasks worked, completed, in-progress, pending, blockers, next-day plan, attachments)
- Draft save + submit workflow
- Duplicate submission prevention per user per date
- Manager visibility rules (Sub-Admin = team, Admin = all, Employee = own)
- Manager dashboard (today's submissions, pending, employee status, unreported)
- Report review (comments, clarification requests, mark reviewed, history preserved)
- History page with filters (employee, date, sub-admin), search, details, CSV export
- Notifications (email + in-app) on submission and review actions

### Non-goals
- Real-time WebSocket notifications (polling/in-app only)
- Integration with external time-tracking tools
- PDF report generation (CSV export only)

### Anti-goals
- Employees can see other employees' reports
- Submitted reports silently overwritten
- Sub-Admins access reports outside their team

---

## 4. Constraints (non-negotiable)

- TDD: tests written before implementation
- Backend-enforced permissions on every endpoint
- Transactions for multi-table writes (submit + notification)
- No hardcoded/dummy data in production paths
- No exposed secrets
- Loading/empty/error/success states
- Fully responsive UI

---

## 5. Approaches considered

| Decision | Options | Recommendation | Why |
|---|---|---|---|
| Duplicate prevention | Unique DB constraint vs app-level check | **Unique DB constraint** on `(userId, reportDate)` | Guarantees correctness at DB level; app checks are UX |
| Draft vs submit | Separate drafts table vs status field on DailyReport | **Status field** (DRAFT/SUBMITTED/REVIEWED) on DailyReport | Simpler, single source of truth |
| Review history | Append-only ReportReview model vs JSON on DailyReport | **Separate ReportReview model** | Queryable, auditable history |
| Attachments | Inline on DailyReport vs separate TaskAttachment reuse | **JSON attachments array on DailyReport** | Reports are self-contained; simpler |
| Notifications | Email only vs in-app only vs both | **Both** (consistent with PHASE 3 TaskBlocker) | Manager notified promptly |
| Export | CSV vs PDF vs Excel | **CSV** | Simple, no extra dependencies |

---

## 6. The how (decisions)

### 6.1 Prisma schema extensions

Extend `DailyReport`:
- tasksWorkedOn, completedWork, workInProgress, pendingWork, blockers, plannedWork (String?)
- attachments (Json?) — array of {fileName, filePath, fileSize, mimeType, uploadedAt}
- reviewComment (String?), reviewedById (String? @db.Uuid), reviewedBy (User relation), reviewedAt (DateTime?)
- `@@unique([userId, reportDate])`

New `ReportReview` model:
- id, dailyReportId, dailyReport relation, reviewerId, reviewer relation, action (SUBMITTED/REVIEWED/CLARIFICATION_REQUESTED), comment, createdAt
- @@index([dailyReportId]), @@index([reviewerId])

### 6.2 Workflow

1. Employee creates report as DRAFT (or updates existing draft for same date)
2. Employee submits → status SUBMITTED, submittedAt set, notification to manager
3. Manager reviews → ReportReview record created, status REVIEWED, reviewComment/reviewedBy/reviewedAt set
4. Manager requests clarification → ReportReview action CLARIFICATION_REQUESTED, notification to employee
5. Employee resubmits clarification → new ReportReview SUBMITTED entry, history preserved

### 6.3 API endpoints

- `GET /daily-reports` — list with scope filters (employee, status, date range, sub-admin)
- `POST /daily-reports` — create draft or submit
- `PATCH /daily-reports/:id` — update draft (only if own draft)
- `POST /daily-reports/:id/submit` — submit draft
- `POST /daily-reports/:id/review` — manager review (reviewComment, action)
- `GET /daily-reports/history` — filtered history with details
- `GET /daily-reports/export` — CSV export
- `GET /dashboard/reports` — manager dashboard aggregates

### 6.4 Frontend pages

- `/employee/daily-report` — submission form (draft/save/submit)
- `/manager/daily-reports` — manager dashboard
- `/reports/history` — history page with filters + export

---

## 7. Phase-wise implementation checklist

- [x] Design document written (this file)
- [x] Design approved by human partner ✅
- [x] Prisma schema extended + client regenerated
- [x] Tests written (TDD): DailyReportsService, ReportReview, controller tests
- [x] Services implemented: DailyReportsService (submit, review, draft), ReportReviewService
- [x] Controllers implemented with RBAC guards
- [x] NotificationModule integration (email + in-app)
- [x] Frontend: submission form, manager dashboard, history page + export
- [x] All tests pass (97 API tests)
- [x] TypeScript compiles cleanly, Vite build succeeds

---

## 8. Acceptance criteria mapping

| Criterion | Verification |
|---|---|
| Employees can submit daily reports | POST /daily-reports creates DRAFT/SUBMITTED record |
| Admin views all employee reports | GET /daily-reports returns all (Admin scope) |
| Sub-Admins view only assigned employees' reports | Scope filter on GET /daily-reports |
| Daily reporting history maintained | ReportReview entries preserve all review actions |
| Review actions recorded | ReportReview model + reviewedBy/reviewedAt |
| Duplicate/unauthorized submissions handled | Unique constraint + 403/409 responses |

---

**Left to the builder:** None — all decisions made. Proceed to implementation.
