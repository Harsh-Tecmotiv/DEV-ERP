# SDD ledger - plan: docs/superpowers/plans/2026-12-10-phase6-calendar.md
(no git repository: commits skipped per plan Global Constraints)
Task 1: complete (no git; tests: npx jest src/tasks/tasks.service.spec.ts -> 14 passed). Implemented partly by the concurrent session before it was closed; verified by my tests.
Task 2: complete (no git; tests: npx jest src/calendar -> 15 passed).
Task 3: complete (no git; tests: npx jest src/calendar -> 19 passed).
Task 4: complete (no git; npx tsc --noEmit clean; npx jest -> 15 suites, 151 passed).
Task 5: complete (no git; npx tsc (web) clean).
Task 6+7: complete together (no git; npx tsc (web) clean). Ruling: the page shell references filter state, so tasks 6 and 7 were verified in one tsc run instead of leaving the shell red between them.
Task 8: complete (no git; api jest -> 15 suites/151 passed; api tsc clean; web tsc clean; vite build succeeds).
Phase 7 Task 1: complete (exceljs installed; shared export-type constants).
Phase 7 Task 2+3: complete (no git; npx jest src/reports -> 11 passed). Ruling: getAnalytics was written alongside Task 2 without its own RED cycle; it was removed, the test added and watched fail, then re-implemented.
Phase 7 Task 4: complete (no git; export.service.spec -> 7 passed). Ruling: replaced the plan's fetchAll helper with streamPages so the tested batching helper is the one the writers actually use.
Phase 7 Task 5: complete (no git; api tsc clean; npx jest -> 17 suites/169 passed). Ruling: rebuilt @erp/shared dist because the API tsc resolves @erp/shared through the stale built dist, not src.
Phase 7 Tasks 6-8: complete (no git; web tsc clean; vite build succeeds).
Phase 7 Task 9: complete (no git; api jest 169 passed; api tsc clean; web tsc clean; web build succeeds).
Phase 8 Task 1: complete (schema: AuditLog/Announcement/SystemSetting + User.avatarUrl/notificationPreferences; prisma generate; mock extended).
Phase 8 Task 2: complete (npx jest src/audit -> 8 passed).
Phase 8 Task 3: complete (npx jest src/profile src/notifications -> 17 passed).
Phase 8 Task 4: complete (npx jest src/settings -> 5 passed).
Phase 8 Task 5: complete (npx jest src/announcements src/notifications -> 18 passed). Old notifications announce endpoint removed (duplicated logic).
Phase 8 Tasks 6-9: complete (web tsc clean; vite build succeeds; routes /team, /announcements, /audit-logs added).
Phase 8 Task 10: complete (api jest -> 22 suites/193 passed; api tsc clean; web tsc clean; web build succeeds).
Phase 6 review Importants fixed in the integration pass: (1) task start/due dates normalized to local midnight on write + day-based change detection; (2) calendar modal submits only changed fields and checks start<=due; (3) filter start date moves the calendar anchor. Tests added for (1).
Deferred Phase 6 review minors: negative-range validation; month-grid entries outside anchor month; sub-admin employee dropdown vs calendar scope; workload request sequencing; extra calendar test coverage incl. web date helpers; upcoming query gt vs gte/filters/duplicates; controller query validation; backend start<=due check against existing due; creator-based access on schedule.
