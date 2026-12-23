import { ForbiddenException, Injectable } from "@nestjs/common";
import * as ExcelJS from "exceljs";
import { orgClock } from "../common/org-time";
import { PrismaService } from "../prisma/prisma.service";
import { ReportExportType, ProjectStatus, Role, TaskStatus, todayIn, zonedDayStart } from "@erp/shared";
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

const DATE = "dd mmm yyyy";
const DATETIME = "dd mmm yyyy hh:mm";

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

const SUMMARY_COLUMNS: ExportColumn[] = [
  { header: "Person", key: "person", width: 24 },
  { header: "Email", key: "email", width: 30 },
  { header: "Completed", key: "completed", width: 13 },
  { header: "In progress", key: "inProgress", width: 13 },
  { header: "Not started", key: "notStarted", width: 13 },
  { header: "Blocked", key: "blocked", width: 11 },
  { header: "Overdue", key: "overdue", width: 11 },
];

const WORK_COLUMNS: ExportColumn[] = [
  { header: "Person", key: "person", width: 24 },
  { header: "Project", key: "project", width: 24 },
  { header: "Task", key: "task", width: 40 },
  { header: "Subtask", key: "subtask", width: 34 },
  { header: "Priority", key: "priority", width: 11 },
];

const DONE_COLUMNS: ExportColumn[] = [
  ...WORK_COLUMNS,
  { header: "Completed on", key: "completedAt", width: 16, numFmt: DATE },
  { header: "Due date", key: "dueDate", width: 16, numFmt: DATE },
  { header: "Finished late", key: "late", width: 15 },
];

const OPEN_COLUMNS: ExportColumn[] = [
  ...WORK_COLUMNS,
  { header: "Status", key: "status", width: 14 },
  { header: "Due date", key: "dueDate", width: 16, numFmt: DATE },
  { header: "Overdue", key: "overdue", width: 11 },
  { header: "Latest comment", key: "comment", width: 50 },
  { header: "Commented on", key: "commentedAt", width: 16, numFmt: DATE },
];

const BLOCKER_COLUMNS: ExportColumn[] = [
  { header: "Person", key: "person", width: 24 },
  { header: "Project", key: "project", width: 24 },
  { header: "Task", key: "task", width: 40 },
  { header: "Subtask", key: "subtask", width: 34 },
  { header: "Reason", key: "reason", width: 46 },
  { header: "Waiting on", key: "waitingOn", width: 24 },
  { header: "Blocked since", key: "since", width: 16, numFmt: DATE },
  { header: "Cleared on", key: "cleared", width: 16, numFmt: DATE },
  { header: "Days blocked", key: "days", width: 14 },
];

const STATUS_LABELS: Record<string, string> = {
  TODO: "Not started",
  IN_PROGRESS: "In progress",
  BLOCKED: "Blocked",
  COMPLETED: "Completed",
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Users have no name field, so "jane.doe@x.com" reads as "Jane Doe". */
function personName(email: string): string {
  return email
    .split("@")[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(" ");
}

const titleCase = (value: string) =>
  value ? value[0] + value.slice(1).toLowerCase() : "";

const toDate = (value: Date | string | null | undefined) =>
  value ? new Date(value) : null;

/** A task or a subtask, flattened to what the report shows. */
interface WorkItem {
  assigneeId: string;
  email: string;
  project: string;
  task: string;
  subtask: string | null;
  priority: string;
  status: string;
  dueDate: Date | null;
  completedAt: Date | null;
  comment: string | null;
  commentedAt: Date | null;
}

@Injectable()
export class ExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reportsService: ReportsService,
  ) {}

  /** Exports are for managers; Sub-Admins are limited to their own team. */
  assertCanExport(currentUser: CurrentUser): void {
    if (currentUser.role === Role.EMPLOYEE) {
      throw new ForbiddenException("You cannot export reports");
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
      pageSetup: { orientation: "landscape", fitToPage: true, fitToHeight: 0 },
    });
    sheet.columns = columns.map((column) => ({
      header: column.header,
      key: column.key,
      width: column.width,
      style: {
        alignment: { vertical: "top", wrapText: true },
        ...(column.numFmt ? { numFmt: column.numFmt } : {}),
      },
    }));
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columns.length },
    };

    const header = sheet.getRow(1);
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF334155" },
    };
    header.alignment = { vertical: "middle" };
    header.height = 22;
    header.commit();

    return sheet;
  }

  private async writeSheet(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    name: string,
    columns: ExportColumn[],
    rows: Record<string, unknown>[],
  ): Promise<void> {
    const sheet = this.createSheet(workbook, name, columns);
    for (const row of rows) sheet.addRow(row).commit();
    await sheet.commit();
  }

  async writeExport(
    type: ReportExportType,
    currentUser: CurrentUser,
    filters: ReportFilters,
    stream: NodeJS.WritableStream,
  ): Promise<{ rows: number }> {
    this.assertCanExport(currentUser);

    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: stream as any,
      useStyles: true,
      useSharedStrings: false,
    });

    const rows =
      type === ReportExportType.EMPLOYEES
        ? await this.writeEmployees(workbook, currentUser, filters)
        : await this.writeWorkReport(workbook, currentUser, filters);

    await workbook.commit();
    return { rows };
  }

  private async writeWorkReport(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    currentUser: CurrentUser,
    filters: ReportFilters,
  ): Promise<number> {
    const { employeeIds } = await this.reportsService.resolveScope(
      currentUser,
      filters,
    );
    const { timeZone, today } = await orgClock(this.prisma);
    const { start, end } = this.reportsService.resolveRange(filters, today);
    const from = zonedDayStart(start, timeZone);
    const to = zonedDayStart(end, timeZone);
    // The organisation's calendar day on which something happened
    const dayOf = (value: Date | string | null | undefined) => {
      const instant = toDate(value);
      return instant ? todayIn(timeZone, instant) : null;
    };

    const assigned = employeeIds ? { assigneeId: { in: employeeIds } } : {};
    const liveProject = { status: { not: ProjectStatus.ARCHIVED } };
    const priority = filters.priority ? { priority: filters.priority } : {};
    // Finished inside the period, or still open and already existing by its end.
    const inPeriod = {
      OR: [
        { completedAt: { gte: from, lt: to } },
        { status: { not: TaskStatus.COMPLETED }, createdAt: { lt: to } },
      ],
    };
    const person = { select: { email: true } };
    const latestComment = {
      orderBy: { createdAt: "desc" as const },
      take: 1,
      select: { content: true, createdAt: true },
    };
    const itemWhere = { ...assigned, ...priority, ...inPeriod, assignee: { isActive: true } };

    const [tasks, subtasks, blockers, members] = await Promise.all([
      this.prisma.task.findMany({
        where: { ...itemWhere, project: liveProject } as any,
        include: {
          assignee: person,
          project: { select: { name: true } },
          comments: latestComment,
        },
        orderBy: { dueDate: "asc" },
        take: EXPORT_MAX_ROWS,
      }),
      this.prisma.subtask.findMany({
        where: { ...itemWhere, task: { project: liveProject } } as any,
        include: {
          assignee: person,
          task: { select: { title: true, project: { select: { name: true } } } },
          comments: latestComment,
        },
        orderBy: { dueDate: "asc" },
        take: EXPORT_MAX_ROWS,
      }),
      this.prisma.taskBlocker.findMany({
        where: {
          blockedDate: { lt: to },
          OR: [{ resolvedDate: null }, { resolvedDate: { gte: from } }],
          task: {
            ...assigned,
            ...priority,
            assignee: { isActive: true },
            project: liveProject,
          },
        } as any,
        include: {
          task: {
            select: {
              title: true,
              assigneeId: true,
              assignee: person,
              project: { select: { name: true } },
            },
          },
        },
        orderBy: { blockedDate: "asc" },
        take: EXPORT_MAX_ROWS,
      }),
      this.prisma.user.findMany({
        where: {
          isActive: true,
          ...(employeeIds
            ? { id: { in: employeeIds } }
            : { role: { in: [Role.SUB_ADMIN, Role.EMPLOYEE] } }),
        },
        select: { id: true, email: true },
      }),
    ]);

    const toItem = (
      row: any,
      project: string,
      task: string,
      subtask: string | null,
    ): WorkItem => ({
      assigneeId: row.assigneeId,
      email: row.assignee?.email ?? "",
      project,
      task,
      subtask,
      priority: titleCase(row.priority),
      status: row.status,
      dueDate: toDate(row.dueDate),
      completedAt: dayOf(row.completedAt),
      comment: row.comments?.[0]?.content ?? null,
      commentedAt: dayOf(row.comments?.[0]?.createdAt),
    });
    const items: WorkItem[] = [
      ...tasks.map((t: any) => toItem(t, t.project?.name ?? "", t.title, null)),
      ...subtasks.map((s: any) =>
        toItem(s, s.task?.project?.name ?? "", s.task?.title ?? "", s.title),
      ),
    ];
    const done = items.filter((i) => i.status === TaskStatus.COMPLETED);
    const open = items.filter((i) => i.status !== TaskStatus.COMPLETED);
    const isOverdue = (i: WorkItem) => !!i.dueDate && i.dueDate < today;

    const byPersonThen = <T extends { person: string }>(rows: T[]) =>
      rows.sort((a, b) => a.person.localeCompare(b.person));

    const people = new Map<string, string>(members.map((m) => [m.id, m.email]));
    for (const item of items) people.set(item.assigneeId, item.email);

    await this.writeSheet(
      workbook,
      "Summary",
      SUMMARY_COLUMNS,
      byPersonThen(
        [...people].map(([id, email]) => {
          const mine = open.filter((i) => i.assigneeId === id);
          const count = (status: string) =>
            mine.filter((i) => i.status === status).length;
          return {
            person: personName(email),
            email,
            completed: done.filter((i) => i.assigneeId === id).length,
            inProgress: count(TaskStatus.IN_PROGRESS),
            notStarted: count(TaskStatus.TODO),
            blocked: count(TaskStatus.BLOCKED),
            overdue: mine.filter(isOverdue).length,
          };
        }),
      ),
    );

    const base = (i: WorkItem) => ({
      person: personName(i.email),
      project: i.project,
      task: i.task,
      subtask: i.subtask,
      priority: i.priority,
    });

    await this.writeSheet(
      workbook,
      "Work done",
      DONE_COLUMNS,
      byPersonThen(
        done.map((i) => ({
          ...base(i),
          completedAt: i.completedAt,
          dueDate: i.dueDate,
          late:
            i.dueDate && i.completedAt
              ? i.completedAt > i.dueDate
                ? "Yes"
                : "No"
              : null,
        })),
      ),
    );

    await this.writeSheet(
      workbook,
      "Still open",
      OPEN_COLUMNS,
      byPersonThen(
        open.map((i) => ({
          ...base(i),
          status: STATUS_LABELS[i.status] ?? i.status,
          dueDate: i.dueDate,
          overdue: isOverdue(i) ? "Yes" : "No",
          comment: i.comment,
          commentedAt: i.commentedAt,
        })),
      ),
    );

    const now = Date.now();
    await this.writeSheet(workbook, "Blockers", BLOCKER_COLUMNS, [
      ...blockers.map((b: any) => ({
        person: personName(b.task.assignee?.email ?? ""),
        project: b.task.project?.name ?? "",
        task: b.task.title,
        subtask: null,
        reason: b.reason,
        waitingOn: b.blockedByPerson,
        since: dayOf(b.blockedDate),
        cleared: dayOf(b.resolvedDate),
        days: Math.floor(
          ((toDate(b.resolvedDate)?.getTime() ?? now) -
            new Date(b.blockedDate).getTime()) /
            DAY_MS,
        ),
      })),
      // Subtasks can be marked blocked but carry no blocker record.
      ...open
        .filter((i) => i.subtask && i.status === TaskStatus.BLOCKED)
        .map((i) => ({
          person: personName(i.email),
          project: i.project,
          task: i.task,
          subtask: i.subtask,
          reason: i.comment,
        })),
    ]);

    return items.length;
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
    const sheet = this.createSheet(workbook, "Employees", EMPLOYEE_COLUMNS);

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
}
