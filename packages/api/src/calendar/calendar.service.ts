import { ForbiddenException, Injectable, Optional } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { DailyReportStatus, ProjectStatus, Role, TaskStatus } from "@erp/shared";
import { CalendarEventsService } from "./calendar-events.service";

export type CalendarView = "month" | "week" | "day";

/** A day counts as overloaded above these thresholds. */
export const OVERLOAD_HOURS = 8;
export const OVERLOAD_TASK_COUNT = 5;

export interface CalendarFilters {
  view?: CalendarView;
  date?: string;
  startDate?: string;
  endDate?: string;
  assigneeId?: string;
  subAdminId?: string;
  status?: string;
  priority?: string;
}

export interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

export interface CalendarEntry {
  kind: "TASK" | "PLANNED_WORK" | "REPORT_REMINDER" | "EVENT";
  id: string;
  title: string;
  date: string;
  start?: string | null;
  due?: string | null;
  completedAt?: string | null;
  status?: string | null;
  priority?: string | null;
  assignee?: { id: string; email: string } | null;
  taskIdentifier?: string | null;
  reportId?: string | null;
  href: string;
  overdue?: boolean;
  // CalendarEvent metadata
  eventId?: string | null;
  description?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  allDay?: boolean;
  category?: string | null;
  location?: string | null;
  visibility?: string | null;
  canEdit?: boolean;
  canDelete?: boolean;
}

@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly calendarEventsService?: CalendarEventsService,
  ) {}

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

  private startOfWeek(date: Date): Date {
    const diff = (date.getDay() + 6) % 7; // Monday = 0
    return this.addDays(date, -diff);
  }

  private resolveRange(filters: CalendarFilters): {
    start: Date;
    end: Date;
    anchor: Date;
  } {
    const anchor = this.normalizeDate(filters.date);

    if (filters.startDate || filters.endDate) {
      const start = this.normalizeDate(filters.startDate ?? filters.endDate);
      const last = this.normalizeDate(filters.endDate ?? filters.startDate);
      return { start, end: this.addDays(last, 1), anchor };
    }

    const view = filters.view ?? "month";
    if (view === "week") {
      const start = this.startOfWeek(anchor);
      return { start, end: this.addDays(start, 7), anchor };
    }
    if (view === "day") {
      return { start: anchor, end: this.addDays(anchor, 1), anchor };
    }
    return {
      start: new Date(anchor.getFullYear(), anchor.getMonth(), 1),
      end: new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1),
      anchor,
    };
  }

  private async resolveScope(
    currentUser: CurrentUser,
    filters: CalendarFilters,
  ): Promise<{ taskWhere: any; employeeIds: string[] | null }> {
    const taskWhere: any = {};

    if (currentUser.role === Role.EMPLOYEE) {
      // An employee always sees only themselves; a foreign id is ignored.
      taskWhere.assigneeId = currentUser.id;
      return { taskWhere, employeeIds: [currentUser.id] };
    }

    if (currentUser.role === Role.SUB_ADMIN) {
      if (filters.subAdminId && filters.subAdminId !== currentUser.id) {
        throw new ForbiddenException("You cannot view another team's calendar");
      }
      const team = await this.prisma.employeeProfile.findMany({
        where: { subAdminId: currentUser.id },
        select: { userId: true },
      });
      const managedIds = team.map((p) => p.userId);
      if (filters.assigneeId && !managedIds.includes(filters.assigneeId)) {
        throw new ForbiddenException(
          "You cannot view this employee's calendar",
        );
      }
      const employeeIds = filters.assigneeId
        ? [filters.assigneeId]
        : managedIds;
      taskWhere.assigneeId = { in: employeeIds };
      return { taskWhere, employeeIds };
    }

    // Admin: whole organization, optionally narrowed.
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

  private rangeClause(start: Date, end: Date) {
    return [
      { startDate: { gte: start, lt: end } },
      { dueDate: { gte: start, lt: end } },
      { completedAt: { gte: start, lt: end } },
      // A task spanning the whole range has neither edge inside it.
      { AND: [{ startDate: { lt: end } }, { dueDate: { gte: start } }] },
    ];
  }

  private toTaskEntry(task: any, anchor: Date): CalendarEntry {
    const date = task.startDate ?? task.dueDate ?? task.completedAt;
    const overdue =
      !!task.dueDate &&
      task.status !== TaskStatus.COMPLETED &&
      new Date(task.dueDate).getTime() < anchor.getTime();

    return {
      kind: "TASK",
      id: task.id,
      title: task.title,
      date: new Date(date ?? anchor).toISOString(),
      start: task.startDate ? new Date(task.startDate).toISOString() : null,
      due: task.dueDate ? new Date(task.dueDate).toISOString() : null,
      completedAt: task.completedAt
        ? new Date(task.completedAt).toISOString()
        : null,
      status: task.status,
      priority: task.priority,
      assignee: task.assignee
        ? { id: task.assignee.id, email: task.assignee.email }
        : null,
      taskIdentifier: task.taskIdentifier,
      href: `/tasks/${task.id}`,
      overdue,
    };
  }

  async getCalendar(currentUser: CurrentUser, filters: CalendarFilters = {}) {
    const { start, end, anchor } = this.resolveRange(filters);
    const scope = await this.resolveScope(currentUser, filters);

    const where: any = {
      ...scope.taskWhere,
      ...(typeof this.prisma.project?.findMany === "function"
        ? { project: { status: { not: ProjectStatus.ARCHIVED } } }
        : {}),
    };
    if (filters.status) where.status = filters.status;
    if (filters.priority) where.priority = filters.priority;
    where.OR = this.rangeClause(start, end);

    const assigneeSelect = { select: { id: true, email: true } };

    const [tasks, upcomingTasks] = await Promise.all([
      this.prisma.task.findMany({
        where,
        include: { assignee: assigneeSelect },
        orderBy: [{ dueDate: "asc" }, { priority: "desc" }],
      }),
      this.prisma.task.findMany({
        where: {
          ...scope.taskWhere,
          ...(typeof this.prisma.project?.findMany === "function"
            ? { project: { status: { not: ProjectStatus.ARCHIVED } } }
            : {}),
          dueDate: { gt: end },
          status: { not: TaskStatus.COMPLETED },
        },
        include: { assignee: assigneeSelect },
        orderBy: { dueDate: "asc" },
        take: 10,
      }),
    ]);

    const plannedWhere: any = {
      reportDate: { gte: start, lt: end },
      plannedWork: { not: null },
    };
    if (scope.employeeIds) plannedWhere.userId = { in: scope.employeeIds };

    const plannedReports = await this.prisma.dailyReport.findMany({
      where: plannedWhere,
      select: {
        id: true,
        reportDate: true,
        plannedWork: true,
        user: { select: { id: true, email: true } },
      },
    });

    const entries: CalendarEntry[] = tasks.map((t) =>
      this.toTaskEntry(t, anchor),
    );

    if (typeof this.prisma.subtask?.findMany === "function") {
      const subWhere: any = {
        ...scope.taskWhere,
        OR: this.rangeClause(start, end),
        task: {
          project: { status: { not: ProjectStatus.ARCHIVED } },
        },
      };
      if (filters.status) subWhere.status = filters.status;
      if (filters.priority) subWhere.priority = filters.priority;

      const subtasks = await this.prisma.subtask.findMany({
        where: subWhere,
        include: { assignee: assigneeSelect },
        orderBy: [{ dueDate: "asc" }, { priority: "desc" }],
      });
      for (const sub of subtasks) {
        const date = sub.startDate ?? sub.dueDate ?? sub.completedAt;
        const overdue =
          !!sub.dueDate &&
          sub.status !== TaskStatus.COMPLETED &&
          new Date(sub.dueDate).getTime() < anchor.getTime();
        entries.push({
          kind: "TASK",
          id: sub.id,
          title: sub.title,
          date: new Date(date ?? anchor).toISOString(),
          start: sub.startDate ? new Date(sub.startDate).toISOString() : null,
          due: sub.dueDate ? new Date(sub.dueDate).toISOString() : null,
          completedAt: sub.completedAt
            ? new Date(sub.completedAt).toISOString()
            : null,
          status: sub.status,
          priority: sub.priority,
          assignee: sub.assignee
            ? { id: sub.assignee.id, email: sub.assignee.email }
            : null,
          taskIdentifier: sub.subtaskIdentifier,
          href: `/tasks/${sub.taskId}`,
          overdue,
        });
      }
    }

    if (this.calendarEventsService) {
      const lastDay = this.addDays(end, -1);
      const { events } = await this.calendarEventsService.getEvents(
        currentUser,
        {
          startDate: this.dateKey(start),
          endDate: this.dateKey(lastDay),
        },
      );
      for (const ev of events) {
        entries.push({
          kind: "EVENT",
          id: ev.id,
          eventId: ev.id,
          title: ev.title,
          date: `${ev.eventDate}T00:00:00`,
          description: ev.description,
          startTime: ev.startTime,
          endTime: ev.endTime,
          allDay: ev.allDay,
          category: ev.category,
          location: ev.location,
          visibility: ev.visibility,
          assignee: ev.createdBy
            ? { id: ev.createdBy.id, email: ev.createdBy.email }
            : null,
          href: `/calendar?event=${ev.id}`,
          canEdit: ev.canEdit,
          canDelete: ev.canDelete,
        });
      }
    }

    for (const report of plannedReports) {
      const text = (report.plannedWork ?? "").trim();
      if (!text) continue;
      entries.push({
        kind: "PLANNED_WORK",
        id: `plan:${report.id}`,
        title: text,
        date: new Date(report.reportDate).toISOString(),
        reportId: report.id,
        assignee: report.user
          ? { id: report.user.id, email: report.user.email }
          : null,
        href:
          currentUser.role === Role.EMPLOYEE
            ? "/daily-report"
            : `/daily-reports/manager?report=${report.id}`,
      });
    }

    // Daily-report reminder for the anchor day, only when it is in range.
    if (anchor >= start && anchor < end) {
      const userWhere: any = { isActive: true };
      if (scope.employeeIds) userWhere.id = { in: scope.employeeIds };
      else userWhere.role = Role.EMPLOYEE;
      userWhere.dailyReports = {
        none: {
          reportDate: { gte: anchor, lt: this.addDays(anchor, 1) },
          status: {
            in: [DailyReportStatus.SUBMITTED, DailyReportStatus.REVIEWED],
          },
        },
      };

      const missing = await this.prisma.user.findMany({
        where: userWhere,
        select: { id: true, email: true },
      });

      for (const user of missing) {
        entries.push({
          kind: "REPORT_REMINDER",
          id: `reminder:${user.id}:${this.dateKey(anchor)}`,
          title: "Daily report not submitted",
          date: anchor.toISOString(),
          assignee: { id: user.id, email: user.email },
          href: "/daily-report",
        });
      }
    }

    entries.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.kind.localeCompare(b.kind) ||
        a.title.localeCompare(b.title),
    );

    const todayEnd = this.addDays(anchor, 1);
    const summary = {
      totalTasks: tasks.length,
      completed: tasks.filter((t) => t.status === TaskStatus.COMPLETED).length,
      overdue: tasks.filter(
        (t) =>
          t.dueDate &&
          t.status !== TaskStatus.COMPLETED &&
          new Date(t.dueDate) < anchor,
      ).length,
      dueToday: tasks.filter(
        (t) =>
          t.dueDate &&
          t.status !== TaskStatus.COMPLETED &&
          new Date(t.dueDate) >= anchor &&
          new Date(t.dueDate) < todayEnd,
      ).length,
    };

    return {
      range: {
        start: this.dateKey(start),
        end: this.dateKey(this.addDays(end, -1)),
      },
      entries,
      upcoming: upcomingTasks.map((t) => this.toTaskEntry(t, anchor)),
      summary,
    };
  }

  async getWorkload(
    currentUser: CurrentUser,
    filters: {
      startDate?: string;
      endDate?: string;
      subAdminId?: string;
      assigneeId?: string;
    } = {},
  ) {
    const { start, end } = this.resolveRange({ ...filters, view: "month" });
    const scope = await this.resolveScope(currentUser, filters);

    const userWhere: any = { isActive: true };
    if (scope.employeeIds) userWhere.id = { in: scope.employeeIds };
    else userWhere.role = Role.EMPLOYEE;

    const [users, tasks] = await Promise.all([
      this.prisma.user.findMany({
        where: userWhere,
        select: { id: true, email: true },
      }),
      this.prisma.task.findMany({
        where: {
          ...scope.taskWhere,
          status: { not: TaskStatus.COMPLETED },
          OR: this.rangeClause(start, end),
        },
        select: {
          id: true,
          title: true,
          assigneeId: true,
          startDate: true,
          dueDate: true,
          estimatedEffort: true,
        },
      }),
    ]);

    const byUser = new Map<string, any[]>();
    for (const task of tasks) {
      const list = byUser.get(task.assigneeId) ?? [];
      list.push(task);
      byUser.set(task.assigneeId, list);
    }

    const rangeLast = this.addDays(end, -1);
    const employees = users.map((user) => {
      const own = byUser.get(user.id) ?? [];
      const days = new Map<string, { taskCount: number; effortHours: number }>();
      let effortHours = 0;

      for (const task of own) {
        const effort = Number(task.estimatedEffort ?? 0);
        effortHours += effort;
        const from = this.normalizeDate(task.startDate ?? task.dueDate);
        const to = this.normalizeDate(task.dueDate ?? task.startDate);
        const first = from < start ? start : from;
        const last = to > rangeLast ? rangeLast : to;
        for (let day = first; day <= last; day = this.addDays(day, 1)) {
          const key = this.dateKey(day);
          const cell = days.get(key) ?? { taskCount: 0, effortHours: 0 };
          cell.taskCount += 1;
          cell.effortHours += effort;
          days.set(key, cell);
        }
      }

      let peakDay: {
        date: string;
        taskCount: number;
        effortHours: number;
      } | null = null;
      for (const [date, cell] of days) {
        if (
          !peakDay ||
          cell.effortHours > peakDay.effortHours ||
          (cell.effortHours === peakDay.effortHours &&
            cell.taskCount > peakDay.taskCount)
        ) {
          peakDay = { date, ...cell };
        }
      }

      const overloaded = [...days.values()].some(
        (cell) =>
          cell.effortHours > OVERLOAD_HOURS ||
          cell.taskCount > OVERLOAD_TASK_COUNT,
      );

      const overlapping: Array<{
        taskIds: [string, string];
        titles: [string, string];
      }> = [];
      for (let i = 0; i < own.length; i++) {
        for (let j = i + 1; j < own.length; j++) {
          const a = own[i];
          const b = own[j];
          const aStart = this.normalizeDate(a.startDate ?? a.dueDate);
          const aEnd = this.normalizeDate(a.dueDate ?? a.startDate);
          const bStart = this.normalizeDate(b.startDate ?? b.dueDate);
          const bEnd = this.normalizeDate(b.dueDate ?? b.startDate);
          if (
            Math.max(aStart.getTime(), bStart.getTime()) <=
            Math.min(aEnd.getTime(), bEnd.getTime())
          ) {
            overlapping.push({
              taskIds: [a.id, b.id],
              titles: [a.title, b.title],
            });
          }
        }
      }

      return {
        userId: user.id,
        email: user.email,
        openTasks: own.length,
        effortHours,
        peakDay,
        overloaded,
        overlapping,
      };
    });

    return {
      range: { start: this.dateKey(start), end: this.dateKey(rangeLast) },
      employees,
    };
  }
}
