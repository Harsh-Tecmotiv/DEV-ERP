import { ForbiddenException, Injectable } from "@nestjs/common";
import * as ExcelJS from "exceljs";
import { PrismaService } from "../prisma/prisma.service";
import {
  DailyReportStatus,
  ReportExportType,
  Role,
  TaskStatus,
} from "@erp/shared";
import { ReportFilters, ReportsService } from "./reports.service";

export const EXPORT_BATCH_SIZE = 500;
export const EXPORT_MAX_ROWS = 50000;

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

interface ExportColumn {
  header: string;
  key: string;
  width: number;
  numFmt?: string;
}

const DATE = "yyyy-mm-dd";
const DATETIME = "yyyy-mm-dd hh:mm";

const EMPLOYEE_COLUMNS: ExportColumn[] = [
  { header: "Employee ID", key: "employeeId", width: 14 },
  { header: "Email", key: "email", width: 28 },
  { header: "Role", key: "role", width: 12 },
  { header: "Active", key: "isActive", width: 8 },
  { header: "Department", key: "department", width: 18 },
  { header: "Phone", key: "phone", width: 16 },
  { header: "Sub-Admin", key: "subAdmin", width: 28 },
  { header: "Reporting Manager", key: "manager", width: 28 },
  { header: "Hire Date", key: "hireDate", width: 14, numFmt: DATE },
  { header: "Last Login", key: "lastLoginAt", width: 20, numFmt: DATETIME },
  { header: "Created At", key: "createdAt", width: 20, numFmt: DATETIME },
];

const TASK_COLUMNS: ExportColumn[] = [
  { header: "Task ID", key: "taskIdentifier", width: 14 },
  { header: "Title", key: "title", width: 36 },
  { header: "Description", key: "description", width: 40 },
  { header: "Status", key: "status", width: 14 },
  { header: "Priority", key: "priority", width: 10 },
  { header: "Assignee", key: "assignee", width: 28 },
  { header: "Created By", key: "createdBy", width: 28 },
  { header: "Due Date", key: "dueDate", width: 14, numFmt: DATE },
  { header: "Start Date", key: "startDate", width: 14, numFmt: DATE },
  { header: "Completed At", key: "completedAt", width: 20, numFmt: DATETIME },
  { header: "Estimated Effort (h)", key: "estimatedEffort", width: 18 },
  { header: "Blocker Reason", key: "blockerReason", width: 32 },
  { header: "Blocked By Person", key: "blockedByPerson", width: 24 },
  { header: "Created At", key: "createdAt", width: 20, numFmt: DATETIME },
];

const DAILY_REPORT_COLUMNS: ExportColumn[] = [
  { header: "Report ID", key: "id", width: 38 },
  { header: "Employee", key: "employee", width: 28 },
  { header: "Date", key: "date", width: 14, numFmt: DATE },
  { header: "Status", key: "status", width: 12 },
  { header: "Submitted At", key: "submittedAt", width: 20, numFmt: DATETIME },
  { header: "Tasks Worked On", key: "tasksWorkedOn", width: 30 },
  { header: "Completed Work", key: "completedWork", width: 30 },
  { header: "In Progress", key: "workInProgress", width: 30 },
  { header: "Pending Work", key: "pendingWork", width: 30 },
  { header: "Blockers", key: "blockers", width: 30 },
  { header: "Planned Work", key: "plannedWork", width: 30 },
  { header: "Review Comment", key: "reviewComment", width: 30 },
  { header: "Reviewed By", key: "reviewedBy", width: 28 },
  { header: "Reviewed At", key: "reviewedAt", width: 20, numFmt: DATETIME },
];

const BLOCKED_TASK_COLUMNS: ExportColumn[] = [
  { header: "Task ID", key: "taskIdentifier", width: 14 },
  { header: "Title", key: "title", width: 36 },
  { header: "Assignee", key: "assignee", width: 28 },
  { header: "Reason", key: "reason", width: 40 },
  { header: "Blocked By Person", key: "blockedByPerson", width: 24 },
  { header: "Blocker Description", key: "blockerDescription", width: 40 },
  { header: "Blocked Since", key: "blockedSince", width: 20, numFmt: DATETIME },
  { header: "Resolved", key: "resolved", width: 10 },
];

const TEAM_PROGRESS_COLUMNS: ExportColumn[] = [
  { header: "Employee", key: "email", width: 28 },
  { header: "Assigned", key: "assigned", width: 10 },
  { header: "Completed", key: "completed", width: 10 },
  { header: "Pending", key: "pending", width: 10 },
  { header: "Blocked", key: "blocked", width: 10 },
  { header: "Overdue", key: "overdue", width: 10 },
  { header: "Effort Hours", key: "effortHours", width: 14 },
  { header: "Reports Submitted", key: "reportsSubmitted", width: 18 },
  { header: "Reports Draft", key: "reportsDraft", width: 14 },
  { header: "Compliance %", key: "complianceRate", width: 14 },
];

const DATE_SUMMARY_COLUMNS: ExportColumn[] = [
  { header: "Date", key: "date", width: 14 },
  { header: "Tasks Created", key: "created", width: 14 },
  { header: "Tasks Completed", key: "completed", width: 16 },
  { header: "Reports Submitted", key: "submitted", width: 18 },
  { header: "Reports Draft", key: "draft", width: 14 },
];

const SHEET_NAMES: Record<ReportExportType, string> = {
  employees: "Employees",
  tasks: "Tasks",
  "daily-reports": "Daily Reports",
  "blocked-tasks": "Blocked Tasks",
  "team-progress": "Team Progress",
  "date-summaries": "Date Summary",
};

@Injectable()
export class ExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reportsService: ReportsService,
  ) {}

  /** Employees cannot export organization or team level records. */
  assertCanExport(type: ReportExportType, currentUser: CurrentUser): void {
    const managerOnly =
      type === ReportExportType.EMPLOYEES ||
      type === ReportExportType.TEAM_PROGRESS;
    if (managerOnly && currentUser.role === Role.EMPLOYEE) {
      throw new ForbiddenException("You cannot export this report");
    }
  }

  /** Fetch pages until a short page arrives or the row cap is reached. */
  async streamPages<T>(
    fetchPage: (skip: number, take: number) => Promise<T[]>,
    onRow: (row: T) => void,
    batchSize = EXPORT_BATCH_SIZE,
  ): Promise<number> {
    let skip = 0;
    let total = 0;
    while (total < EXPORT_MAX_ROWS) {
      const take = Math.min(batchSize, EXPORT_MAX_ROWS - total);
      const page = await fetchPage(skip, take);
      for (const row of page) onRow(row);
      total += page.length;
      if (page.length < take) break;
      skip += page.length;
    }
    return total;
  }

  private createSheet(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    name: string,
    columns: ExportColumn[],
  ): ExcelJS.Worksheet {
    const sheet = workbook.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: 1 }],
    });
    sheet.columns = columns.map((column) => ({
      header: column.header,
      key: column.key,
      width: column.width,
      ...(column.numFmt ? { style: { numFmt: column.numFmt } } : {}),
    }));

    const header = sheet.getRow(1);
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0F172A" },
    };
    header.alignment = { vertical: "middle" };
    header.height = 20;
    header.commit();

    return sheet;
  }

  private applyDateFilter(where: any, filters: ReportFilters): void {
    const start = filters.startDate
      ? this.reportsService.normalizeDate(filters.startDate)
      : undefined;
    const end = filters.endDate
      ? this.reportsService.normalizeDate(filters.endDate)
      : undefined;
    const endExclusive = end
      ? new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1)
      : undefined;
    if (!start && !endExclusive) return;

    const range: any = {};
    if (start) range.gte = start;
    if (endExclusive) range.lt = endExclusive;

    where.AND = [
      ...(where.AND ?? []),
      {
        OR: [
          { dueDate: range },
          { startDate: range },
          { completedAt: range },
          { createdAt: range },
        ],
      },
    ];
  }

  async writeExport(
    type: ReportExportType,
    currentUser: CurrentUser,
    filters: ReportFilters,
    stream: NodeJS.WritableStream,
  ): Promise<{ rows: number }> {
    this.assertCanExport(type, currentUser);

    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: stream as any,
      useStyles: true,
      useSharedStrings: false,
    });

    let rows = 0;
    switch (type) {
      case ReportExportType.EMPLOYEES:
        rows = await this.writeEmployees(workbook, currentUser, filters);
        break;
      case ReportExportType.TASKS:
        rows = await this.writeTasks(workbook, currentUser, filters);
        break;
      case ReportExportType.DAILY_REPORTS:
        rows = await this.writeDailyReports(workbook, currentUser, filters);
        break;
      case ReportExportType.BLOCKED_TASKS:
        rows = await this.writeBlockedTasks(workbook, currentUser, filters);
        break;
      case ReportExportType.TEAM_PROGRESS:
        rows = await this.writeTeamProgress(workbook, currentUser, filters);
        break;
      case ReportExportType.DATE_SUMMARIES:
        rows = await this.writeDateSummaries(workbook, currentUser, filters);
        break;
    }

    await workbook.commit();
    return { rows };
  }

  private async writeEmployees(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    currentUser: CurrentUser,
    filters: ReportFilters,
  ): Promise<number> {
    const { employeeIds } = await this.reportsService.resolveScope(
      currentUser,
      filters,
    );
    const sheet = this.createSheet(workbook, SHEET_NAMES.employees, EMPLOYEE_COLUMNS);

    const count = await this.streamPages(
      (skip, take) =>
        this.prisma.user.findMany({
          where: {
            isActive: true,
            ...(employeeIds
              ? { id: { in: employeeIds } }
              : { role: { in: [Role.SUB_ADMIN, Role.EMPLOYEE] } }),
          },
          select: {
            id: true,
            email: true,
            role: true,
            isActive: true,
            lastLoginAt: true,
            createdAt: true,
            employeeProfile: {
              select: {
                employeeId: true,
                department: true,
                phone: true,
                hireDate: true,
                subAdmin: { select: { email: true } },
                reportingManager: { select: { email: true } },
              },
            },
          },
          orderBy: { email: "asc" },
          skip,
          take,
        }),
      (user) => {
        sheet
          .addRow({
            employeeId: user.employeeProfile?.employeeId ?? user.id,
            email: user.email,
            role: user.role,
            isActive: user.isActive,
            department: user.employeeProfile?.department ?? null,
            phone: user.employeeProfile?.phone ?? null,
            subAdmin: user.employeeProfile?.subAdmin?.email ?? null,
            manager: user.employeeProfile?.reportingManager?.email ?? null,
            hireDate: user.employeeProfile?.hireDate
              ? new Date(user.employeeProfile.hireDate)
              : null,
            lastLoginAt: user.lastLoginAt ? new Date(user.lastLoginAt) : null,
            createdAt: new Date(user.createdAt),
          })
          .commit();
      },
    );

    await sheet.commit();
    return count;
  }

  private async writeTasks(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    currentUser: CurrentUser,
    filters: ReportFilters,
  ): Promise<number> {
    const { taskWhere } = await this.reportsService.resolveScope(
      currentUser,
      filters,
    );
    const where: any = { ...taskWhere };
    if (filters.status) where.status = filters.status;
    if (filters.priority) where.priority = filters.priority;
    this.applyDateFilter(where, filters);

    const sheet = this.createSheet(workbook, SHEET_NAMES.tasks, TASK_COLUMNS);

    const count = await this.streamPages(
      (skip, take) =>
        this.prisma.task.findMany({
          where,
          include: {
            assignee: { select: { email: true } },
            createdBy: { select: { email: true } },
            blockers: {
              where: { resolvedDate: null },
              orderBy: { blockedDate: "desc" },
              take: 1,
            },
          },
          orderBy: { createdAt: "desc" },
          skip,
          take,
        }),
      (task) => {
        const activeBlocker = task.blockers?.[0];
        sheet
          .addRow({
            taskIdentifier: task.taskIdentifier,
            title: task.title,
            description: task.description ?? null,
            status: task.status,
            priority: task.priority,
            assignee: task.assignee?.email ?? null,
            createdBy: task.createdBy?.email ?? null,
            dueDate: task.dueDate ? new Date(task.dueDate) : null,
            startDate: task.startDate ? new Date(task.startDate) : null,
            completedAt: task.completedAt ? new Date(task.completedAt) : null,
            estimatedEffort: task.estimatedEffort
              ? Number(task.estimatedEffort)
              : null,
            blockerReason: activeBlocker?.reason ?? null,
            blockedByPerson: activeBlocker?.blockedByPerson ?? null,
            createdAt: new Date(task.createdAt),
          })
          .commit();
      },
    );

    await sheet.commit();
    return count;
  }

  private async writeDailyReports(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    currentUser: CurrentUser,
    filters: ReportFilters,
  ): Promise<number> {
    const { employeeIds } = await this.reportsService.resolveScope(
      currentUser,
      filters,
    );
    const where: any = {};
    if (employeeIds) where.userId = { in: employeeIds };
    if (
      filters.status &&
      Object.values(DailyReportStatus).includes(
        filters.status as DailyReportStatus,
      )
    ) {
      where.status = filters.status;
    }

    const start = filters.startDate
      ? this.reportsService.normalizeDate(filters.startDate)
      : undefined;
    const end = filters.endDate
      ? this.reportsService.normalizeDate(filters.endDate)
      : undefined;
    const endExclusive = end
      ? new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1)
      : undefined;
    if (start || endExclusive) {
      where.reportDate = {
        ...(start ? { gte: start } : {}),
        ...(endExclusive ? { lt: endExclusive } : {}),
      };
    }

    const sheet = this.createSheet(
      workbook,
      SHEET_NAMES["daily-reports"],
      DAILY_REPORT_COLUMNS,
    );

    const count = await this.streamPages(
      (skip, take) =>
        this.prisma.dailyReport.findMany({
          where,
          include: {
            user: { select: { email: true } },
            reviewedBy: { select: { email: true } },
          },
          orderBy: { reportDate: "desc" },
          skip,
          take,
        }),
      (report) => {
        sheet
          .addRow({
            id: report.id,
            employee: report.user?.email ?? null,
            date: new Date(report.reportDate),
            status: report.status,
            submittedAt: report.submittedAt
              ? new Date(report.submittedAt)
              : null,
            tasksWorkedOn: report.tasksWorkedOn ?? null,
            completedWork: report.completedWork ?? null,
            workInProgress: report.workInProgress ?? null,
            pendingWork: report.pendingWork ?? null,
            blockers: report.blockers ?? null,
            plannedWork: report.plannedWork ?? null,
            reviewComment: report.reviewComment ?? null,
            reviewedBy: report.reviewedBy?.email ?? null,
            reviewedAt: report.reviewedAt ? new Date(report.reviewedAt) : null,
          })
          .commit();
      },
    );

    await sheet.commit();
    return count;
  }

  private async writeBlockedTasks(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    currentUser: CurrentUser,
    filters: ReportFilters,
  ): Promise<number> {
    const { taskWhere } = await this.reportsService.resolveScope(
      currentUser,
      filters,
    );
    const where: any = { ...taskWhere, status: TaskStatus.BLOCKED };
    if (filters.priority) where.priority = filters.priority;
    this.applyDateFilter(where, filters);

    const sheet = this.createSheet(
      workbook,
      SHEET_NAMES["blocked-tasks"],
      BLOCKED_TASK_COLUMNS,
    );

    const count = await this.streamPages(
      (skip, take) =>
        this.prisma.task.findMany({
          where,
          include: {
            assignee: { select: { email: true } },
            blockers: {
              orderBy: { blockedDate: "desc" },
              take: 1,
            },
          },
          orderBy: { updatedAt: "desc" },
          skip,
          take,
        }),
      (task) => {
        const blocker = task.blockers[0];
        sheet
          .addRow({
            taskIdentifier: task.taskIdentifier,
            title: task.title,
            assignee: task.assignee?.email ?? null,
            reason: blocker?.reason ?? null,
            blockedByPerson: blocker?.blockedByPerson ?? null,
            blockerDescription: blocker?.description ?? null,
            blockedSince: blocker?.blockedDate
              ? new Date(blocker.blockedDate)
              : null,
            resolved: blocker?.resolvedDate ? "Yes" : "No",
          })
          .commit();
      },
    );

    await sheet.commit();
    return count;
  }

  private async writeTeamProgress(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    currentUser: CurrentUser,
    filters: ReportFilters,
  ): Promise<number> {
    const overview = await this.reportsService.getOverview(
      currentUser,
      currentUser.role === Role.ADMIN ? "org" : "team",
      filters,
    );

    const sheet = this.createSheet(
      workbook,
      SHEET_NAMES["team-progress"],
      TEAM_PROGRESS_COLUMNS,
    );
    for (const row of overview.employees) {
      sheet
        .addRow({
          email: row.email,
          assigned: row.assigned,
          completed: row.completed,
          pending: row.pending,
          blocked: row.blocked,
          overdue: row.overdue,
          effortHours: row.effortHours,
          reportsSubmitted: row.reportsSubmitted,
          reportsDraft: row.reportsDraft,
          complianceRate: row.complianceRate,
        })
        .commit();
    }

    await sheet.commit();
    return overview.employees.length;
  }

  private async writeDateSummaries(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    currentUser: CurrentUser,
    filters: ReportFilters,
  ): Promise<number> {
    const scope =
      currentUser.role === Role.ADMIN
        ? "org"
        : currentUser.role === Role.SUB_ADMIN
          ? "team"
          : "me";
    const overview = await this.reportsService.getOverview(
      currentUser,
      scope,
      filters,
    );

    const byDate = new Map<
      string,
      {
        date: string;
        created: number;
        completed: number;
        submitted: number;
        draft: number;
      }
    >();
    for (const row of overview.completionTrend) {
      byDate.set(row.date, {
        date: row.date,
        created: row.created,
        completed: row.completed,
        submitted: 0,
        draft: 0,
      });
    }
    for (const row of overview.reportTrend) {
      const current = byDate.get(row.date) ?? {
        date: row.date,
        created: 0,
        completed: 0,
        submitted: 0,
        draft: 0,
      };
      current.submitted = row.submitted;
      current.draft = row.draft;
      byDate.set(row.date, current);
    }

    const sheet = this.createSheet(
      workbook,
      SHEET_NAMES["date-summaries"],
      DATE_SUMMARY_COLUMNS,
    );
    const rows = [...byDate.values()].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    for (const row of rows) {
      sheet.addRow(row).commit();
    }

    await sheet.commit();
    return rows.length;
  }
}
