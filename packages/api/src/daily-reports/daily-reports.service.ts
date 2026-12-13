import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "../notifications/notification.service";
import { Role, DailyReportStatus, NotificationCategory } from "@erp/shared";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

interface CreateDraftInput {
  reportDate?: string;
  projectId?: string | null;
  taskId?: string | null;
  subtaskId?: string | null;
  tasksWorkedOn?: string;
  completedWork?: string;
  workInProgress?: string;
  pendingWork?: string;
  blockers?: string;
  plannedWork?: string;
  attachments?: any[];
}

interface ReviewReportInput {
  action: "REVIEWED" | "CLARIFICATION_REQUESTED";
  comment?: string;
}

interface ReportFilters {
  userId?: string;
  userIds?: string[];
  subAdminId?: string;
  status?: DailyReportStatus;
  startDate?: string;
  endDate?: string;
  reportDate?: string;
  search?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class DailyReportsService {
  private readonly logger = new Logger(DailyReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  private normalizeReportDate(input?: string | Date): Date {
    // Parse the written calendar date directly: `new Date("2026-12-10")`
    // is UTC midnight and would shift a day in negative-offset timezones.
    if (typeof input === "string") {
      const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(input);
      if (match) {
        return new Date(
          Number(match[1]),
          Number(match[2]) - 1,
          Number(match[3]),
        );
      }
    }

    const date = input ? new Date(input) : new Date();
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException("Invalid report date");
    }
    // Store one report per calendar day, normalized to local midnight.
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  private dayRange(date: Date) {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { start, end };
  }

  private reportFields(data: CreateDraftInput) {
    // undefined = leave unchanged on PATCH (and use the default on create);
    // an empty/blank value clears the field.
    const text = (value?: string) =>
      value === undefined ? undefined : value.trim() ? value : null;

    return {
      ...(data.projectId !== undefined ? { projectId: data.projectId || null } : {}),
      ...(data.taskId !== undefined ? { taskId: data.taskId || null } : {}),
      ...(data.subtaskId !== undefined ? { subtaskId: data.subtaskId || null } : {}),
      tasksWorkedOn: text(data.tasksWorkedOn),
      completedWork: text(data.completedWork),
      workInProgress: text(data.workInProgress),
      pendingWork: text(data.pendingWork),
      blockers: text(data.blockers),
      plannedWork: text(data.plannedWork),
      attachments:
        data.attachments === undefined ? undefined : (data.attachments as any),
    };
  }

  async createDraft(data: CreateDraftInput, currentUser: CurrentUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: currentUser.id },
    });

    if (!user || !user.isActive) {
      throw new NotFoundException("User not found");
    }

    const reportDate = this.normalizeReportDate(data.reportDate);
    const { start, end } = this.dayRange(reportDate);

    // Check for existing report on this date
    const existing = await this.prisma.dailyReport.findFirst({
      where: {
        userId: currentUser.id,
        reportDate: { gte: start, lt: end },
      },
    });

    if (existing) {
      // Allow updating a draft; reject overwriting submitted/reviewed
      if (existing.status !== DailyReportStatus.DRAFT) {
        throw new BadRequestException(
          "Cannot modify a submitted or reviewed report",
        );
      }
      return this.prisma.dailyReport.update({
        where: { id: existing.id },
        data: this.reportFields(data),
      });
    }

    try {
      return await this.prisma.dailyReport.create({
        data: {
          userId: currentUser.id,
          reportDate,
          status: DailyReportStatus.DRAFT,
          ...this.reportFields(data),
        },
      });
    } catch (err: any) {
      // Unique constraint (userId, reportDate): two requests raced.
      if (err?.code === "P2002") {
        throw new ConflictException("A report already exists for this date");
      }
      throw err;
    }
  }

  async submitReport(reportId: string, currentUser: CurrentUser) {
    const report = await this.prisma.dailyReport.findUnique({
      where: { id: reportId },
      include: {
        user: true,
        reviews: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });

    if (!report) {
      throw new NotFoundException("Report not found");
    }

    // Only the owner can submit their own report
    if (report.userId !== currentUser.id) {
      throw new ForbiddenException("You cannot submit this report");
    }

    const awaitingClarification =
      report.reviews?.[0]?.action === "CLARIFICATION_REQUESTED";

    if (
      report.status !== DailyReportStatus.DRAFT &&
      !(report.status === DailyReportStatus.SUBMITTED && awaitingClarification)
    ) {
      throw new BadRequestException("already submitted");
    }

    const submittedAt = new Date();
    const [updatedReport] = await this.prisma.$transaction([
      this.prisma.dailyReport.update({
        where: { id: reportId },
        data: {
          status: DailyReportStatus.SUBMITTED,
          submittedAt,
        },
      }),
      this.prisma.reportReview.create({
        data: {
          dailyReportId: reportId,
          reviewerId: currentUser.id,
          action: DailyReportStatus.SUBMITTED,
          comment: "Report submitted",
        },
      }),
    ]);

    // Notify the reporting manager, Sub-Admin, and Admins.
    // Best effort: a notification failure must not fail the submission,
    // which is already committed.
    try {
      const recipients = await this.notificationService.getReportRecipients(
        currentUser.id,
      );
      await this.notificationService.notifyUsers(recipients, {
        type: "DAILY_REPORT_SUBMITTED",
        category: NotificationCategory.REPORT,
        title: "Daily Report Submitted",
        content: `${currentUser.email} submitted a daily report for ${new Date(
          report.reportDate,
        ).toLocaleDateString()}`,
        link: `/daily-reports/manager?report=${report.id}`,
        dedupeKey: `REPORT_SUBMITTED:${report.id}:${submittedAt.getTime()}`,
      });
    } catch (err: any) {
      this.logger.warn(
        `Could not notify report recipients: ${err?.message ?? err}`,
      );
    }

    return updatedReport;
  }

  async updateDraft(
    reportId: string,
    data: CreateDraftInput,
    currentUser: CurrentUser,
  ) {
    const report = await this.prisma.dailyReport.findUnique({
      where: { id: reportId },
      include: { reviews: { orderBy: { createdAt: "desc" }, take: 1 } },
    });

    if (!report) {
      throw new NotFoundException("Report not found");
    }

    if (report.userId !== currentUser.id) {
      throw new ForbiddenException("You cannot edit this report");
    }

    const awaitingClarification =
      report.reviews?.[0]?.action === "CLARIFICATION_REQUESTED";

    if (
      report.status !== DailyReportStatus.DRAFT &&
      !awaitingClarification
    ) {
      throw new BadRequestException(
        "Cannot modify a submitted or reviewed report",
      );
    }

    return this.prisma.dailyReport.update({
      where: { id: reportId },
      data: this.reportFields(data),
    });
  }

  async getReportById(reportId: string, currentUser: CurrentUser) {
    const report = await this.prisma.dailyReport.findUnique({
      where: { id: reportId },
      include: {
        user: { select: { id: true, email: true, role: true } },
        reviewedBy: { select: { id: true, email: true } },
        project: { select: { id: true, projectIdentifier: true, name: true } },
        task: { select: { id: true, taskIdentifier: true, title: true } },
        subtask: { select: { id: true, subtaskIdentifier: true, title: true } },
        reviews: {
          include: {
            reviewer: { select: { id: true, email: true, role: true } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!report) {
      throw new NotFoundException("Report not found");
    }

    if (!(await this.canManageReport(report.userId, currentUser))) {
      throw new ForbiddenException("You cannot view this report");
    }

    return report;
  }

  private async canManageReport(
    reportUserId: string,
    currentUser: CurrentUser,
  ): Promise<boolean> {
    if (currentUser.role === Role.ADMIN) {
      return true;
    }
    if (reportUserId === currentUser.id) {
      return true;
    }
    if (currentUser.role !== Role.SUB_ADMIN) {
      return false;
    }
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId: reportUserId },
    });
    return (
      !!profile &&
      (profile.subAdminId === currentUser.id ||
        profile.reportingManagerId === currentUser.id)
    );
  }

  async reviewReport(
    reportId: string,
    data: ReviewReportInput,
    currentUser: CurrentUser,
  ) {
    const report = await this.prisma.dailyReport.findUnique({
      where: { id: reportId },
      include: {
        user: true,
        reviews: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });

    if (!report) {
      throw new NotFoundException("Report not found");
    }

    // Permission: Admin or Sub-Admin with scope can review
    if (currentUser.role === Role.EMPLOYEE) {
      throw new ForbiddenException("You cannot review this report");
    }

    if (currentUser.role === Role.SUB_ADMIN) {
      const profile = await this.prisma.employeeProfile.findUnique({
        where: { userId: report.userId },
      });
      if (
        profile?.subAdminId !== currentUser.id &&
        profile?.reportingManagerId !== currentUser.id
      ) {
        throw new ForbiddenException("You cannot review this report");
      }
    }

    if (report.status !== DailyReportStatus.SUBMITTED) {
      throw new BadRequestException("Only submitted reports can be reviewed");
    }

    if (report.reviews?.[0]?.action === "CLARIFICATION_REQUESTED") {
      throw new BadRequestException(
        "This report is awaiting the employee's clarification response",
      );
    }

    if (data.action === "CLARIFICATION_REQUESTED") {
      if (!data.comment || data.comment.trim().length === 0) {
        throw new BadRequestException("comment is required");
      }
    }

    const updateData: any = {};
    if (data.action === DailyReportStatus.REVIEWED) {
      updateData.status = DailyReportStatus.REVIEWED;
      updateData.reviewComment = data.comment || null;
      updateData.reviewedById = currentUser.id;
      updateData.reviewedAt = new Date();
    }

    const [updatedReport, review] = await this.prisma.$transaction([
      this.prisma.dailyReport.update({
        where: { id: reportId },
        data: updateData,
      }),
      this.prisma.reportReview.create({
        data: {
          dailyReportId: reportId,
          reviewerId: currentUser.id,
          action: data.action,
          comment: data.comment || null,
        },
      }),
    ]);

    // Best effort: the review is already committed.
    try {
      await this.notificationService.createNotification({
        userId: report.userId,
        type:
          data.action === DailyReportStatus.REVIEWED
            ? "DAILY_REPORT_REVIEWED"
            : "DAILY_REPORT_CLARIFICATION_REQUESTED",
        category: NotificationCategory.REPORT,
        title:
          data.action === DailyReportStatus.REVIEWED
            ? "Daily Report Reviewed"
            : "Clarification Requested",
        content: data.comment || "Your daily report has been reviewed",
        link: "/daily-report",
        dedupeKey:
          data.action === DailyReportStatus.REVIEWED
            ? `REPORT_REVIEWED:${review.id}`
            : `REPORT_CLARIFY:${review.id}`,
      });
    } catch (err: any) {
      this.logger.warn(
        `Could not notify employee ${report.userId}: ${err?.message ?? err}`,
      );
    }

    return updatedReport;
  }

  private async getManagedUserIds(
    currentUser: CurrentUser,
  ): Promise<string[]> {
    const profiles = await this.prisma.employeeProfile.findMany({
      where: {
        OR: [
          { subAdminId: currentUser.id },
          { reportingManagerId: currentUser.id },
        ],
      },
      select: { userId: true },
    });
    return profiles.map((p) => p.userId);
  }

  async findAll(currentUser: CurrentUser, filters: ReportFilters = {}) {
    const where: any = {};

    // Organizational scope: null means unrestricted (Admin).
    let scopedUserIds: string[] | null = null;

    if (currentUser.role === Role.SUB_ADMIN) {
      scopedUserIds = await this.getManagedUserIds(currentUser);
      where.userId = { in: scopedUserIds };
    } else if (currentUser.role === Role.EMPLOYEE) {
      scopedUserIds = [currentUser.id];
      where.userId = currentUser.id;
    }

    if (filters.userId) {
      if (scopedUserIds && !scopedUserIds.includes(filters.userId)) {
        throw new ForbiddenException(
          "You cannot view this employee's reports",
        );
      }
      where.userId = filters.userId;
    }

    if (filters.userIds?.length) {
      const allowed = scopedUserIds
        ? filters.userIds.filter((id) => scopedUserIds!.includes(id))
        : filters.userIds;
      where.userId = { in: allowed };
    }

    if (filters.subAdminId) {
      if (currentUser.role === Role.EMPLOYEE) {
        throw new ForbiddenException(
          "You cannot filter reports by Sub-Admin",
        );
      }
      if (
        currentUser.role === Role.SUB_ADMIN &&
        filters.subAdminId !== currentUser.id
      ) {
        throw new ForbiddenException(
          "You cannot view another Sub-Admin's reports",
        );
      }

      const profiles = await this.prisma.employeeProfile.findMany({
        where: { subAdminId: filters.subAdminId },
        select: { userId: true },
      });
      let ids = profiles.map((p) => p.userId);
      if (scopedUserIds) {
        ids = ids.filter((id) => scopedUserIds!.includes(id));
      }
      where.userId = { in: ids };
    }

    if (filters.status) where.status = filters.status;

    const dateFilter: { gte?: Date; lt?: Date } = {};
    if (filters.startDate) {
      dateFilter.gte = this.normalizeReportDate(filters.startDate);
    }
    if (filters.endDate) {
      dateFilter.lt = this.dayRange(
        this.normalizeReportDate(filters.endDate),
      ).end;
    }
    if (filters.reportDate) {
      const { start, end } = this.dayRange(
        this.normalizeReportDate(filters.reportDate),
      );
      dateFilter.gte = start;
      dateFilter.lt = end;
    }
    if (dateFilter.gte || dateFilter.lt) where.reportDate = dateFilter;

    if (filters.search?.trim()) {
      const term = filters.search.trim();
      where.OR = [
        { tasksWorkedOn: { contains: term, mode: "insensitive" } },
        { completedWork: { contains: term, mode: "insensitive" } },
        { workInProgress: { contains: term, mode: "insensitive" } },
        { pendingWork: { contains: term, mode: "insensitive" } },
        { blockers: { contains: term, mode: "insensitive" } },
        { plannedWork: { contains: term, mode: "insensitive" } },
        { user: { email: { contains: term, mode: "insensitive" } } },
      ];
    }

    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;

    const [reports, total] = await this.prisma.$transaction([
      this.prisma.dailyReport.findMany({
        where,
        include: {
          user: { select: { id: true, email: true, role: true } },
          reviewedBy: { select: { id: true, email: true } },
          project: { select: { id: true, projectIdentifier: true, name: true } },
          task: { select: { id: true, taskIdentifier: true, title: true } },
          subtask: { select: { id: true, subtaskIdentifier: true, title: true } },
        },
        orderBy: { reportDate: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.dailyReport.count({ where }),
    ]);

    return {
      reports,
      total,
      page,
      limit,
    };
  }

  async getDashboardStats(currentUser: CurrentUser) {
    const { start, end } = this.dayRange(this.normalizeReportDate());

    // null = unrestricted (Admin).
    let scopeIds: string[] | null = null;
    if (currentUser.role === Role.SUB_ADMIN) {
      scopeIds = await this.getManagedUserIds(currentUser);
    } else if (currentUser.role === Role.EMPLOYEE) {
      scopeIds = [currentUser.id];
    }

    const reportWhere: any = { reportDate: { gte: start, lt: end } };
    if (scopeIds) reportWhere.userId = { in: scopeIds };

    const [employees, todaysReports, reportsByStatusRaw] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          role: Role.EMPLOYEE,
          isActive: true,
          ...(scopeIds ? { id: { in: scopeIds } } : {}),
        },
        select: { id: true, email: true },
      }),
      this.prisma.dailyReport.findMany({
        where: reportWhere,
        include: { user: { select: { id: true, email: true } } },
        orderBy: { submittedAt: "desc" },
      }),
      this.prisma.dailyReport.groupBy({
        by: ["status"],
        where: reportWhere,
        _count: true,
      }),
    ]);

    // For each employee keep the most advanced report of the day.
    const rank = (status: string) =>
      status === DailyReportStatus.REVIEWED
        ? 3
        : status === DailyReportStatus.SUBMITTED
          ? 2
          : 1;
    const latestByUser = new Map<string, (typeof todaysReports)[number]>();
    for (const r of todaysReports) {
      const previous = latestByUser.get(r.userId);
      if (!previous || rank(r.status) > rank(previous.status)) {
        latestByUser.set(r.userId, r);
      }
    }

    const submitted = todaysReports.filter(
      (r) =>
        r.status === DailyReportStatus.SUBMITTED ||
        r.status === DailyReportStatus.REVIEWED,
    );
    const drafts = todaysReports.filter(
      (r) => r.status === DailyReportStatus.DRAFT,
    );

    const employeeStatuses = employees.map((e) => {
      const r = latestByUser.get(e.id);
      return {
        userId: e.id,
        email: e.email,
        status: r?.status ?? "MISSING",
        reportId: r?.id ?? null,
        submittedAt: r?.submittedAt ?? null,
      };
    });

    const employeesWithoutReport = employeeStatuses.filter(
      (s) =>
        s.status !== DailyReportStatus.SUBMITTED &&
        s.status !== DailyReportStatus.REVIEWED,
    ).length;

    const reportsByStatus: Record<string, number> = {};
    for (const row of reportsByStatusRaw) {
      reportsByStatus[row.status] = row._count as number;
    }

    const todaySummary = {
      completed: submitted.filter((r) => !!r.completedWork?.trim()).length,
      inProgress: submitted.filter((r) => !!r.workInProgress?.trim()).length,
      blockers: submitted.filter((r) => !!r.blockers?.trim()).length,
    };

    const blockedReports = submitted
      .filter((r) => !!r.blockers?.trim())
      .map((r) => ({
        id: r.id,
        employee: r.user?.email,
        blockers: r.blockers,
      }));

    const recentSubmissions = [...submitted]
      .sort(
        (a, b) =>
          new Date(b.submittedAt ?? 0).getTime() -
          new Date(a.submittedAt ?? 0).getTime(),
      )
      .slice(0, 10)
      .map((r) => ({
        id: r.id,
        employee: r.user?.email,
        status: r.status,
        submittedAt: r.submittedAt,
      }));

    return {
      submittedToday: submitted.length,
      pendingReports: drafts.length,
      totalEmployees: employees.length,
      employeesWithoutReport,
      reportsByStatus,
      recentSubmissions,
      employeeStatuses,
      todaySummary,
      blockedReports,
    };
  }

  async exportReports(
    currentUser: CurrentUser,
    filters: ReportFilters = {},
  ) {
    const { reports } = await this.findAll(currentUser, {
      ...filters,
      page: 1,
      limit: 10000,
    });

    const headers = [
      "Report Date",
      "Employee",
      "Status",
      "Tasks Worked On",
      "Completed Work",
      "Work In Progress",
      "Pending Work",
      "Blockers",
      "Planned Work",
      "Submitted At",
      "Review Comment",
      "Reviewed By",
      "Reviewed At",
    ];

    const rows = reports.map((r: any) => [
      r.reportDate,
      r.user.email,
      r.status,
      r.tasksWorkedOn || "",
      r.completedWork || "",
      r.workInProgress || "",
      r.pendingWork || "",
      r.blockers || "",
      r.plannedWork || "",
      r.submittedAt || "",
      r.reviewComment || "",
      r.reviewedBy?.email || "",
      r.reviewedAt || "",
    ]);

    // Prevent CSV formula injection when the file is opened in a spreadsheet.
    const sanitizeCell = (cell: any) => {
      const value = cell === null || cell === undefined ? "" : String(cell);
      return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    };

    const csv = [headers, ...rows]
      .map((row) =>
        row
          .map((cell: any) => `"${sanitizeCell(cell).replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");

    return { data: csv, filename: `daily-reports-${new Date().toISOString().slice(0, 10)}.csv` };
  }
}
