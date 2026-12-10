import { ForbiddenException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { DailyReportStatus, Role, TaskStatus } from "@erp/shared";

export type ReportScope = "org" | "team" | "me";

export interface ReportFilters {
  startDate?: string;
  endDate?: string;
  assigneeId?: string;
  subAdminId?: string;
  status?: string;
  priority?: string;
}

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

export interface ReportEmployeeRow {
  userId: string;
  email: string;
  assigned: number;
  completed: number;
  pending: number;
  blocked: number;
  overdue: number;
  effortHours: number;
  reportsSubmitted: number;
  reportsDraft: number;
  complianceRate: number;
}

export interface ReportOverview {
  scope: ReportScope;
  range: { start: string; end: string };
  summary: {
    totalTasks: number;
    completed: number;
    pending: number;
    inProgress: number;
    blocked: number;
    overdue: number;
    completionRate: number;
  };
  byStatus: { status: string; count: number }[];
  byPriority: { priority: string; count: number }[];
  employees: ReportEmployeeRow[];
  subAdmins: {
    subAdminId: string;
    email: string;
    teamSize: number;
    tasks: number;
    completed: number;
    blocked: number;
    reportsSubmitted: number;
  }[];
  blockedTasks: {
    id: string;
    taskIdentifier: string;
    title: string;
    assignee: string | null;
    reason: string | null;
    blockedSince: string | null;
  }[];
  overdueTasks: {
    id: string;
    taskIdentifier: string;
    title: string;
    assignee: string | null;
    dueDate: string | null;
    priority: string;
  }[];
  completionTrend: { date: string; completed: number; created: number }[];
  reportTrend: { date: string; submitted: number; draft: number }[];
  reportingHistory: {
    id: string;
    date: string;
    employee: string | null;
    status: string;
    submittedAt: string | null;
  }[];
  upcomingDeadlines: {
    id: string;
    title: string;
    assignee: string | null;
    dueDate: string | null;
  }[];
}

export interface ReportAnalytics {
  taskDistribution: { name: string; value: number }[];
  completionTrends: { date: string; completed: number; created: number }[];
  employeeWorkload: {
    email: string;
    openTasks: number;
    effortHours: number;
    blocked: number;
  }[];
  priorityDistribution: { name: string; value: number }[];
  reportSubmissionTrends: { date: string; submitted: number; draft: number }[];
  contextNote: string;
}

const STATUSES = [
  TaskStatus.TODO,
  TaskStatus.IN_PROGRESS,
  TaskStatus.BLOCKED,
  TaskStatus.COMPLETED,
];
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Local-midnight date from a Date, a `YYYY-MM-DD` string, or today. */
  normalizeDate(input?: string | Date): Date {
    if (!input) {
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }
    if (input instanceof Date) {
      return new Date(input.getFullYear(), input.getMonth(), input.getDate());
    }
    const [y, m, d] = input.slice(0, 10).split("-").map(Number);
    if (!y || !m || !d) {
      const now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }
    return new Date(y, m - 1, d);
  }

  private addDays(date: Date, days: number): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  }

  private dateKey(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  private resolveRange(filters: ReportFilters): { start: Date; end: Date } {
    if (filters.startDate || filters.endDate) {
      const start = this.normalizeDate(filters.startDate ?? filters.endDate);
      const last = this.normalizeDate(filters.endDate ?? filters.startDate);
      return { start, end: this.addDays(last, 1) };
    }
    const today = this.normalizeDate();
    return { start: this.addDays(today, -29), end: this.addDays(today, 1) };
  }

  private rangeClause(start: Date, end: Date) {
    return [
      { startDate: { gte: start, lt: end } },
      { dueDate: { gte: start, lt: end } },
      { completedAt: { gte: start, lt: end } },
      { createdAt: { gte: start, lt: end } },
      { AND: [{ startDate: { lt: end } }, { dueDate: { gte: start } }] },
    ];
  }

  private workingDays(start: Date, end: Date): number {
    let count = 0;
    for (let day = new Date(start); day < end; day = this.addDays(day, 1)) {
      const weekday = day.getDay();
      if (weekday !== 0 && weekday !== 6) count++;
    }
    return count;
  }

  /** Organizational scope shared by reports and exports. */
  async resolveScope(
    currentUser: CurrentUser,
    filters: ReportFilters,
  ): Promise<{ taskWhere: any; employeeIds: string[] | null }> {
    const taskWhere: any = {};

    if (currentUser.role === Role.EMPLOYEE) {
      taskWhere.assigneeId = currentUser.id;
      return { taskWhere, employeeIds: [currentUser.id] };
    }

    if (currentUser.role === Role.SUB_ADMIN) {
      if (filters.subAdminId && filters.subAdminId !== currentUser.id) {
        throw new ForbiddenException("You cannot view another team's reports");
      }
      const team = await this.prisma.employeeProfile.findMany({
        where: { subAdminId: currentUser.id },
        select: { userId: true },
      });
      const managedIds = team.map((p) => p.userId);
      if (filters.assigneeId && !managedIds.includes(filters.assigneeId)) {
        throw new ForbiddenException("You cannot view this employee's reports");
      }
      const employeeIds = filters.assigneeId
        ? [filters.assigneeId]
        : managedIds;
      taskWhere.assigneeId = { in: employeeIds };
      return { taskWhere, employeeIds };
    }

    // Admin
    let employeeIds: string[] | null = null;
    if (filters.subAdminId) {
      const team = await this.prisma.employeeProfile.findMany({
        where: { subAdminId: filters.subAdminId },
        select: { userId: true },
      });
      employeeIds = team.map((p) => p.userId);
    }
    if (filters.assigneeId) {
      employeeIds = employeeIds
        ? employeeIds.filter((id) => id === filters.assigneeId)
        : [filters.assigneeId];
    }
    if (employeeIds) taskWhere.assigneeId = { in: employeeIds };
    return { taskWhere, employeeIds };
  }

  async getOverview(
    currentUser: CurrentUser,
    scope: ReportScope,
    filters: ReportFilters = {},
  ): Promise<ReportOverview> {
    const { start, end } = this.resolveRange(filters);
    const { taskWhere, employeeIds } =
      await this.resolveScope(currentUser, filters);

    const where: any = { ...taskWhere };
    if (filters.status) where.status = filters.status;
    if (filters.priority) where.priority = filters.priority;
    where.OR = this.rangeClause(start, end);

    const reportWhere: any = { reportDate: { gte: start, lt: end } };
    if (employeeIds) reportWhere.userId = { in: employeeIds };

    const today = this.normalizeDate();
    const memberWhere: any = { role: Role.EMPLOYEE, isActive: true };
    if (employeeIds) memberWhere.id = { in: employeeIds };

    const [tasks, reports, members, upcoming, profiles] = await Promise.all([
      this.prisma.task.findMany({
        where,
        include: {
          assignee: { select: { id: true, email: true } },
          blockers: {
            where: { resolvedDate: null },
            orderBy: { blockedDate: "desc" },
            take: 1,
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.dailyReport.findMany({
        where: reportWhere,
        include: { user: { select: { id: true, email: true } } },
        orderBy: { reportDate: "desc" },
      }),
      this.prisma.user.findMany({
        where: memberWhere,
        select: { id: true, email: true },
      }),
      this.prisma.task.findMany({
        where: {
          ...taskWhere,
          status: { not: TaskStatus.COMPLETED },
          dueDate: { gte: today },
        },
        include: { assignee: { select: { id: true, email: true } } },
        orderBy: { dueDate: "asc" },
        take: 10,
      }),
      scope === "org"
        ? this.prisma.employeeProfile.findMany({
            where: { subAdminId: { not: null } },
            select: {
              userId: true,
              subAdminId: true,
              subAdmin: { select: { id: true, email: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const byStatus = new Map<string, number>(
      STATUSES.map((status) => [status, 0]),
    );
    const byPriority = new Map<string, number>(
      PRIORITIES.map((priority) => [priority, 0]),
    );

    const employees = new Map<string, ReportEmployeeRow>();
    for (const member of members) {
      employees.set(member.id, {
        userId: member.id,
        email: member.email,
        assigned: 0,
        completed: 0,
        pending: 0,
        blocked: 0,
        overdue: 0,
        effortHours: 0,
        reportsSubmitted: 0,
        reportsDraft: 0,
        complianceRate: 0,
      });
    }

    const completedByDay = new Map<string, number>();
    const createdByDay = new Map<string, number>();

    let completed = 0;
    let inProgress = 0;
    let blocked = 0;
    let overdue = 0;

    for (const task of tasks) {
      const isCompleted = task.status === TaskStatus.COMPLETED;
      const isBlocked = task.status === TaskStatus.BLOCKED;
      const isOverdue =
        !!task.dueDate && !isCompleted && new Date(task.dueDate) < today;

      if (isCompleted) completed++;
      if (task.status === TaskStatus.IN_PROGRESS) inProgress++;
      if (isBlocked) blocked++;
      if (isOverdue) overdue++;

      byStatus.set(task.status, (byStatus.get(task.status) ?? 0) + 1);
      byPriority.set(task.priority, (byPriority.get(task.priority) ?? 0) + 1);

      const row = employees.get(task.assigneeId) ?? {
        userId: task.assigneeId,
        email: task.assignee?.email ?? "unknown",
        assigned: 0,
        completed: 0,
        pending: 0,
        blocked: 0,
        overdue: 0,
        effortHours: 0,
        reportsSubmitted: 0,
        reportsDraft: 0,
        complianceRate: 0,
      };
      row.assigned++;
      if (isCompleted) row.completed++;
      else if (isBlocked) row.blocked++;
      else row.pending++;
      if (isOverdue) row.overdue++;
      if (!isCompleted) row.effortHours += Number(task.estimatedEffort ?? 0);
      employees.set(task.assigneeId, row);

      if (task.completedAt) {
        const key = this.dateKey(new Date(task.completedAt));
        if (new Date(task.completedAt) >= start && new Date(task.completedAt) < end) {
          completedByDay.set(key, (completedByDay.get(key) ?? 0) + 1);
        }
      }
      if (task.createdAt) {
        const key = this.dateKey(new Date(task.createdAt));
        if (new Date(task.createdAt) >= start && new Date(task.createdAt) < end) {
          createdByDay.set(key, (createdByDay.get(key) ?? 0) + 1);
        }
      }
    }

    const submittedByDay = new Map<string, number>();
    const draftByDay = new Map<string, number>();
    for (const report of reports) {
      const key = this.dateKey(new Date(report.reportDate));
      const row = employees.get(report.userId);
      const isSubmitted =
        report.status === DailyReportStatus.SUBMITTED ||
        report.status === DailyReportStatus.REVIEWED;
      if (isSubmitted) {
        submittedByDay.set(key, (submittedByDay.get(key) ?? 0) + 1);
        if (row) row.reportsSubmitted++;
      } else {
        draftByDay.set(key, (draftByDay.get(key) ?? 0) + 1);
        if (row) row.reportsDraft++;
      }
    }

    const expectedDays = this.workingDays(start, end);
    for (const row of employees.values()) {
      row.complianceRate =
        expectedDays > 0
          ? Math.min(
              100,
              Math.round((row.reportsSubmitted / expectedDays) * 100),
            )
          : 0;
    }

    const trendKeys = new Set<string>([
      ...completedByDay.keys(),
      ...createdByDay.keys(),
    ]);
    const completionTrend = [...trendKeys]
      .sort()
      .map((date) => ({
        date,
        completed: completedByDay.get(date) ?? 0,
        created: createdByDay.get(date) ?? 0,
      }));

    const reportKeys = new Set<string>([
      ...submittedByDay.keys(),
      ...draftByDay.keys(),
    ]);
    const reportTrend = [...reportKeys].sort().map((date) => ({
      date,
      submitted: submittedByDay.get(date) ?? 0,
      draft: draftByDay.get(date) ?? 0,
    }));

    // Sub-Admin rollups for the organization scope.
    const subAdmins: ReportOverview["subAdmins"] = [];
    if (scope === "org") {
      const grouped = new Map<
        string,
        { email: string; userIds: string[] }
      >();
      for (const profile of profiles) {
        if (!profile.subAdminId) continue;
        const group = grouped.get(profile.subAdminId) ?? {
          email: profile.subAdmin?.email ?? "unknown",
          userIds: [],
        };
        group.userIds.push(profile.userId);
        grouped.set(profile.subAdminId, group);
      }
      for (const [subAdminId, group] of grouped) {
        const teamTasks = tasks.filter((t) =>
          group.userIds.includes(t.assigneeId),
        );
        const teamReports = reports.filter((r) =>
          group.userIds.includes(r.userId),
        );
        subAdmins.push({
          subAdminId,
          email: group.email,
          teamSize: group.userIds.length,
          tasks: teamTasks.length,
          completed: teamTasks.filter(
            (t) => t.status === TaskStatus.COMPLETED,
          ).length,
          blocked: teamTasks.filter((t) => t.status === TaskStatus.BLOCKED)
            .length,
          reportsSubmitted: teamReports.filter(
            (r) =>
              r.status === DailyReportStatus.SUBMITTED ||
              r.status === DailyReportStatus.REVIEWED,
          ).length,
        });
      }
    }

    const totalTasks = tasks.length;
    return {
      scope,
      range: {
        start: this.dateKey(start),
        end: this.dateKey(this.addDays(end, -1)),
      },
      summary: {
        totalTasks,
        completed,
        pending: totalTasks - completed - blocked,
        inProgress,
        blocked,
        overdue,
        completionRate:
          totalTasks > 0 ? Math.round((completed / totalTasks) * 100) : 0,
      },
      byStatus: STATUSES.map((status) => ({
        status,
        count: byStatus.get(status) ?? 0,
      })),
      byPriority: PRIORITIES.map((priority) => ({
        priority,
        count: byPriority.get(priority) ?? 0,
      })),
      employees: [...employees.values()].sort((a, b) =>
        a.email.localeCompare(b.email),
      ),
      subAdmins,
      blockedTasks: tasks
        .filter(
          (t) => t.status === TaskStatus.BLOCKED || t.blockers.length > 0,
        )
        .map((t) => ({
          id: t.id,
          taskIdentifier: t.taskIdentifier,
          title: t.title,
          assignee: t.assignee?.email ?? null,
          reason: t.blockers[0]?.reason ?? null,
          blockedSince: t.blockers[0]?.blockedDate
            ? new Date(t.blockers[0].blockedDate).toISOString()
            : null,
        })),
      overdueTasks: tasks
        .filter(
          (t) =>
            !!t.dueDate &&
            t.status !== TaskStatus.COMPLETED &&
            new Date(t.dueDate) < today,
        )
        .map((t) => ({
          id: t.id,
          taskIdentifier: t.taskIdentifier,
          title: t.title,
          assignee: t.assignee?.email ?? null,
          dueDate: t.dueDate ? new Date(t.dueDate).toISOString() : null,
          priority: t.priority,
        })),
      completionTrend,
      reportTrend,
      reportingHistory: reports.slice(0, 20).map((r) => ({
        id: r.id,
        date: this.dateKey(new Date(r.reportDate)),
        employee: r.user?.email ?? null,
        status: r.status,
        submittedAt: r.submittedAt ? new Date(r.submittedAt).toISOString() : null,
      })),
      upcomingDeadlines: upcoming.map((t) => ({
        id: t.id,
        title: t.title,
        assignee: t.assignee?.email ?? null,
        dueDate: t.dueDate ? new Date(t.dueDate).toISOString() : null,
      })),
    };
  }

  async getAnalytics(
    currentUser: CurrentUser,
    scope: ReportScope,
    filters: ReportFilters = {},
  ): Promise<ReportAnalytics> {
    const overview = await this.getOverview(currentUser, scope, filters);

    return {
      taskDistribution: overview.byStatus.map((row) => ({
        name: row.status,
        value: row.count,
      })),
      completionTrends: overview.completionTrend,
      employeeWorkload: overview.employees.map((row) => ({
        email: row.email,
        openTasks: row.pending + row.blocked,
        effortHours: row.effortHours,
        blocked: row.blocked,
      })),
      priorityDistribution: overview.byPriority.map((row) => ({
        name: row.priority,
        value: row.count,
      })),
      reportSubmissionTrends: overview.reportTrend,
      contextNote:
        "Counts show activity, not productivity. Compare with priority, effort, and blocked time.",
    };
  }
}
