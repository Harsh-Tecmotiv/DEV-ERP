import { Test } from "@nestjs/testing";
import { DailyReportsService } from "./daily-reports.service";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { NotificationService } from "../notifications/notification.service";
import { Role, DailyReportStatus } from "@erp/shared";

describe("DailyReportsService", () => {
  let service: DailyReportsService;
  let prisma: typeof mockPrismaService;
  let notificationService: NotificationService;

  const admin = { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN, isActive: true };
  const subAdmin = { id: "sub-1", email: "sub@erp.test", role: Role.SUB_ADMIN, isActive: true };
  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE, isActive: true };

  const report = {
    id: "report-1",
    userId: "emp-1",
    reportDate: new Date("2026-12-10"),
    status: DailyReportStatus.SUBMITTED,
    tasksWorkedOn: "Login page",
    completedWork: "Fixed login bug",
    workInProgress: "OAuth setup",
    pendingWork: "Unit tests",
    blockers: "Waiting on API",
    plannedWork: "Deploy to staging",
    submittedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
    user: { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE },
    employeeProfile: { subAdminId: "sub-1", reportingManagerId: "sub-1" },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    notificationService = {
      createNotification: jest.fn().mockResolvedValue({}),
      notifyUsers: jest.fn().mockResolvedValue(0),
      getReportRecipients: jest.fn().mockResolvedValue(["sub-1"]),
    } as unknown as NotificationService;
    service = new DailyReportsService(
      mockPrismaService as unknown as PrismaService,
      notificationService,
    );
    prisma = mockPrismaService;
  });

  describe("createDraft - employee saves draft", () => {
    it("should create a draft report", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);
      prisma.dailyReport.findUnique.mockResolvedValue(null); // no existing report for date
      prisma.dailyReport.create.mockResolvedValue({
        ...report,
        status: DailyReportStatus.DRAFT,
        submittedAt: null,
      });

      const result = await service.createDraft(
        {
          reportDate: "2026-12-10",
          tasksWorkedOn: "Login page",
          completedWork: "Fixed login bug",
          workInProgress: "OAuth setup",
          pendingWork: "Unit tests",
          blockers: "Waiting on API",
          plannedWork: "Deploy to staging",
        },
        employee,
      );

      expect(prisma.dailyReport.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: "emp-1",
            status: DailyReportStatus.DRAFT,
            tasksWorkedOn: "Login page",
          }),
        }),
      );
      expect(result.status).toBe(DailyReportStatus.DRAFT);
    });

    it("should reject draft for non-existent user", async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.createDraft(
          { reportDate: "2026-12-10", tasksWorkedOn: "x" },
          { ...employee, id: "nonexistent" },
        ),
      ).rejects.toThrow("not found");
    });

    it("should allow updating existing draft for same date", async () => {
      const existingDraft = { ...report, status: DailyReportStatus.DRAFT, submittedAt: null };
      prisma.user.findUnique.mockResolvedValue(employee);
      prisma.dailyReport.findFirst.mockResolvedValue(existingDraft);
      prisma.dailyReport.update.mockResolvedValue({ ...existingDraft, tasksWorkedOn: "Updated" });

      const result = await service.createDraft(
        {
          reportDate: "2026-12-10",
          tasksWorkedOn: "Updated",
        },
        employee,
      );

      expect(prisma.dailyReport.update).toHaveBeenCalledWith({
        where: { id: existingDraft.id },
        data: expect.objectContaining({ tasksWorkedOn: "Updated" }),
      });
    });
  });

  describe("submitReport - submit draft", () => {
    it("should submit a draft report", async () => {
      const draft = { ...report, status: DailyReportStatus.DRAFT, submittedAt: null };
      prisma.dailyReport.findUnique.mockResolvedValue(draft);
      prisma.dailyReport.update.mockResolvedValue({ ...draft, status: DailyReportStatus.SUBMITTED, submittedAt: new Date() });
      prisma.reportReview.create.mockResolvedValue({});
      prisma.notification.create.mockResolvedValue({});

      const result = await service.submitReport("report-1", employee);

      expect(prisma.dailyReport.update).toHaveBeenCalledWith({
        where: { id: "report-1" },
        data: expect.objectContaining({
          status: DailyReportStatus.SUBMITTED,
          submittedAt: expect.any(Date),
        }),
      });
      expect(prisma.reportReview.create).toHaveBeenCalled();
      expect(result.status).toBe(DailyReportStatus.SUBMITTED);
    });

    it("should reject submitting an already submitted report", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue(report); // already SUBMITTED

      await expect(service.submitReport("report-1", employee)).rejects.toThrow(
        "already submitted",
      );
    });

    it("should notify every report recipient on submit", async () => {
      const draft = {
        ...report,
        status: DailyReportStatus.DRAFT,
        submittedAt: null,
      };
      prisma.dailyReport.findUnique.mockResolvedValue(draft);
      prisma.dailyReport.update.mockResolvedValue({
        ...draft,
        status: DailyReportStatus.SUBMITTED,
      });
      prisma.reportReview.create.mockResolvedValue({ id: "review-1" });
      (notificationService.getReportRecipients as jest.Mock).mockResolvedValue([
        "sub-1",
        "admin-1",
      ]);

      await service.submitReport("report-1", employee);

      expect(notificationService.notifyUsers).toHaveBeenCalledWith(
        ["sub-1", "admin-1"],
        expect.objectContaining({
          type: "DAILY_REPORT_SUBMITTED",
          category: "REPORT",
        }),
      );
    });

    it("should reject submitting another employee's report", async () => {
      const othersReport = { ...report, userId: "emp-2" };
      prisma.dailyReport.findUnique.mockResolvedValue(othersReport);

      await expect(service.submitReport("report-1", employee)).rejects.toThrow(
        "cannot submit this report",
      );
    });
  });

  describe("reviewReport - manager review", () => {
    it("should allow manager to review and add comment", async () => {
      const submitted = { ...report, status: DailyReportStatus.SUBMITTED };
      prisma.dailyReport.findUnique.mockResolvedValue(submitted);
      prisma.employeeProfile.findUnique.mockResolvedValue({
        userId: "emp-1",
        subAdminId: "sub-1",
        reportingManagerId: "sub-1",
      });
      prisma.dailyReport.update.mockResolvedValue({
        ...submitted,
        status: DailyReportStatus.REVIEWED,
        reviewComment: "Good work",
        reviewedById: "sub-1",
        reviewedAt: new Date(),
      });
      prisma.reportReview.create.mockResolvedValue({});
      prisma.notification.create.mockResolvedValue({});

      const result = await service.reviewReport(
        "report-1",
        {
          action: DailyReportStatus.REVIEWED,
          comment: "Good work",
        },
        subAdmin,
      );

      expect(prisma.reportReview.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            dailyReportId: "report-1",
            reviewerId: "sub-1",
            action: DailyReportStatus.REVIEWED,
            comment: "Good work",
          }),
        }),
      );
      expect(result.status).toBe(DailyReportStatus.REVIEWED);
    });

    it("should reject non-manager reviewing", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue(report);

      await expect(
        service.reviewReport(
          "report-1",
          { action: DailyReportStatus.REVIEWED, comment: "ok" },
          employee,
        ),
      ).rejects.toThrow("cannot review this report");
    });

    it("should reject clarifying without comment", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue(report);
      prisma.employeeProfile.findUnique.mockResolvedValue({
        userId: "emp-1",
        subAdminId: "sub-1",
        reportingManagerId: "sub-1",
      });

      await expect(
        service.reviewReport(
          "report-1",
          { action: "CLARIFICATION_REQUESTED", comment: "" },
          subAdmin,
        ),
      ).rejects.toThrow("comment is required");
    });
  });

  describe("findAll - organizational scope", () => {
    it("Admin can see all reports", async () => {
      prisma.dailyReport.findMany.mockResolvedValue([report]);
      prisma.dailyReport.count.mockResolvedValue(1);

      const result = await service.findAll(admin, {});

      expect(prisma.dailyReport.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
      expect(result.reports.length).toBe(1);
    });

    it("Sub-Admin can only see team reports", async () => {
      const teamMember = {
        ...employee,
        employeeProfile: { subAdminId: "sub-1" },
      };
      prisma.employeeProfile.findMany.mockResolvedValue([
        { userId: "emp-1", subAdminId: "sub-1" },
      ]);
      prisma.dailyReport.findMany.mockResolvedValue([report]);
      prisma.dailyReport.count.mockResolvedValue(1);

      const result = await service.findAll(subAdmin, {});

      expect(prisma.dailyReport.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: { in: ["emp-1"] },
          }),
        }),
      );
      expect(result.reports.length).toBe(1);
    });

    it("Employee can only see own reports", async () => {
      prisma.dailyReport.findMany.mockResolvedValue([report]);
      prisma.dailyReport.count.mockResolvedValue(1);

      const result = await service.findAll(employee, {});

      expect(prisma.dailyReport.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ userId: "emp-1" }),
        }),
      );
    });
  });

  describe("createDraft - duplicate handling", () => {
    it("should return a conflict when the unique constraint is violated", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);
      prisma.dailyReport.findFirst.mockResolvedValue(null);
      prisma.dailyReport.create.mockRejectedValue(
        Object.assign(new Error("Unique constraint failed"), { code: "P2002" }),
      );

      await expect(
        service.createDraft({ reportDate: "2026-12-10" }, employee),
      ).rejects.toThrow("already exists for this date");
    });
  });

  describe("updateDraft - edit a draft or a report awaiting clarification", () => {
    it("should update the owner's draft", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue({
        ...report,
        status: DailyReportStatus.DRAFT,
        reviews: [],
      });
      prisma.dailyReport.update.mockResolvedValue({
        ...report,
        status: DailyReportStatus.DRAFT,
        tasksWorkedOn: "More work",
      });

      await service.updateDraft(
        "report-1",
        { tasksWorkedOn: "More work" },
        employee,
      );

      expect(prisma.dailyReport.update).toHaveBeenCalledWith({
        where: { id: "report-1" },
        data: expect.objectContaining({ tasksWorkedOn: "More work" }),
      });
    });

    it("should reject editing another user's report", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue({
        ...report,
        userId: "emp-2",
        reviews: [],
      });

      await expect(
        service.updateDraft("report-1", { tasksWorkedOn: "x" }, employee),
      ).rejects.toThrow("cannot edit this report");
    });

    it("should allow editing after clarification was requested", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue({
        ...report,
        status: DailyReportStatus.SUBMITTED,
        reviews: [{ action: "CLARIFICATION_REQUESTED" }],
      });
      prisma.dailyReport.update.mockResolvedValue({
        ...report,
        tasksWorkedOn: "Fixed",
      });

      await service.updateDraft(
        "report-1",
        { tasksWorkedOn: "Fixed" },
        employee,
      );

      expect(prisma.dailyReport.update).toHaveBeenCalled();
    });
  });

  describe("submitReport - resubmission after clarification", () => {
    it("should allow resubmission and record a new SUBMITTED review", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue({
        ...report,
        status: DailyReportStatus.SUBMITTED,
        reviews: [{ action: "CLARIFICATION_REQUESTED" }],
      });
      prisma.dailyReport.update.mockResolvedValue({
        ...report,
        status: DailyReportStatus.SUBMITTED,
      });
      prisma.reportReview.create.mockResolvedValue({});
      prisma.employeeProfile.findUnique.mockResolvedValue({
        userId: "emp-1",
        reportingManagerId: "sub-1",
      });

      await service.submitReport("report-1", employee);

      expect(prisma.reportReview.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: DailyReportStatus.SUBMITTED,
          }),
        }),
      );
    });
  });

  describe("getDashboardStats - manager overview", () => {
    const todaySubmitted = {
      ...report,
      id: "r1",
      userId: "emp-1",
      status: DailyReportStatus.SUBMITTED,
      submittedAt: new Date(),
      user: { id: "emp-1", email: "emp@erp.test" },
    };
    const todayDraft = {
      ...report,
      id: "r2",
      userId: "emp-2",
      status: DailyReportStatus.DRAFT,
      submittedAt: null,
      user: { id: "emp-2", email: "emp2@erp.test" },
    };

    beforeEach(() => {
      prisma.employeeProfile.findMany.mockResolvedValue([
        { userId: "emp-1" },
        { userId: "emp-2" },
      ]);
      prisma.user.findMany.mockResolvedValue([
        { id: "emp-1", email: "emp@erp.test" },
        { id: "emp-2", email: "emp2@erp.test" },
      ]);
      prisma.dailyReport.findMany.mockResolvedValue([
        todaySubmitted,
        todayDraft,
      ]);
      prisma.dailyReport.groupBy.mockResolvedValue([
        { status: DailyReportStatus.SUBMITTED, _count: 1 },
        { status: DailyReportStatus.DRAFT, _count: 1 },
      ]);
    });

    it("scopes sub-admin queries by the employee id field", async () => {
      await service.getDashboardStats(subAdmin);

      const userWhere = (prisma.user.findMany as jest.Mock).mock.calls[0][0]
        .where;
      expect(userWhere.id).toEqual({ in: ["emp-1", "emp-2"] });
      expect(userWhere.userId).toBeUndefined();

      const reportWhere = (prisma.dailyReport.findMany as jest.Mock).mock
        .calls[0][0].where;
      expect(reportWhere.userId).toEqual({ in: ["emp-1", "emp-2"] });
    });

    it("computes submitted, pending and missing counts", async () => {
      const result = await service.getDashboardStats(subAdmin);

      expect(result.submittedToday).toBe(1);
      expect(result.pendingReports).toBe(1);
      expect(result.employeesWithoutReport).toBe(1); // emp-2 only has a draft
    });

    it("lists employee-wise reporting statuses", async () => {
      const result = await service.getDashboardStats(subAdmin);

      expect(result.employeeStatuses).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ userId: "emp-1", status: "SUBMITTED" }),
          expect.objectContaining({ userId: "emp-2", status: "DRAFT" }),
        ]),
      );
    });

    it("summarizes completed work, work in progress and blockers", async () => {
      prisma.dailyReport.findMany.mockResolvedValue([
        {
          ...todaySubmitted,
          completedWork: "done",
          workInProgress: "wip",
          blockers: "blocked",
        },
        {
          ...todaySubmitted,
          id: "r3",
          completedWork: "done2",
          workInProgress: null,
          blockers: "blocked2",
        },
      ]);

      const result = await service.getDashboardStats(subAdmin);

      expect(result.todaySummary).toEqual({
        completed: 2,
        inProgress: 1,
        blockers: 2,
      });
      expect(result.blockedReports).toHaveLength(2);
    });

    it("does not scope an admin's queries", async () => {
      await service.getDashboardStats(admin);

      const userWhere = (prisma.user.findMany as jest.Mock).mock.calls[0][0]
        .where;
      expect(userWhere.id).toBeUndefined();
    });
  });

  describe("findAll - filters and authorization", () => {
    beforeEach(() => {
      prisma.dailyReport.findMany.mockResolvedValue([report]);
      prisma.dailyReport.count.mockResolvedValue(1);
    });

    it("rejects an employee requesting another user's reports", async () => {
      await expect(
        service.findAll(employee, { userId: "emp-2" }),
      ).rejects.toThrow("cannot view this employee");
    });

    it("rejects a sub-admin requesting reports outside their team", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);

      await expect(
        service.findAll(subAdmin, { userId: "emp-9" }),
      ).rejects.toThrow("cannot view this employee");
    });

    it("allows a sub-admin to filter within their team", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);

      await service.findAll(subAdmin, { userId: "emp-1" });

      expect(prisma.dailyReport.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ userId: "emp-1" }),
        }),
      );
    });

    it("resolves the sub-admin filter for an admin", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([
        { userId: "emp-1" },
        { userId: "emp-2" },
      ]);

      await service.findAll(admin, { subAdminId: "sub-1" });

      expect(prisma.employeeProfile.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ subAdminId: "sub-1" }),
        }),
      );
      expect(prisma.dailyReport.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: { in: ["emp-1", "emp-2"] },
          }),
        }),
      );
    });

    it("searches across report text and employee email", async () => {
      await service.findAll(admin, { search: "login" });

      const where = (prisma.dailyReport.findMany as jest.Mock).mock
        .calls[0][0].where;
      expect(where.OR).toEqual(
        expect.arrayContaining([
          { tasksWorkedOn: { contains: "login", mode: "insensitive" } },
          { user: { email: { contains: "login", mode: "insensitive" } } },
        ]),
      );
    });

    it("filters an exact report date", async () => {
      await service.findAll(admin, { reportDate: "2026-12-10" });

      const where = (prisma.dailyReport.findMany as jest.Mock).mock
        .calls[0][0].where;
      expect(where.reportDate.gte).toBeInstanceOf(Date);
      expect(where.reportDate.lt).toBeInstanceOf(Date);
    });

    it("passes filters to the export", async () => {
      const spy = jest.spyOn(service, "findAll");

      await service.exportReports(admin, {
        status: DailyReportStatus.SUBMITTED,
      });

      expect(spy).toHaveBeenCalledWith(
        admin,
        expect.objectContaining({ status: DailyReportStatus.SUBMITTED }),
      );
    });
  });

  describe("getReportById - details and authorization", () => {
    it("should return a report with its review history for its owner", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue({
        ...report,
        reviews: [{ action: "SUBMITTED" }],
      });

      const result = await service.getReportById("report-1", employee);

      expect(result.reviews).toHaveLength(1);
    });

    it("should allow an Admin to view any report", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue({
        ...report,
        reviews: [],
      });

      const result = await service.getReportById("report-1", admin);

      expect(result.id).toBe("report-1");
    });

    it("should allow an in-scope Sub-Admin to view a report", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue({
        ...report,
        reviews: [],
      });
      prisma.employeeProfile.findUnique.mockResolvedValue({
        userId: "emp-1",
        subAdminId: "sub-1",
        reportingManagerId: "sub-1",
      });

      const result = await service.getReportById("report-1", subAdmin);

      expect(result.id).toBe("report-1");
    });

    it("should reject an unrelated Sub-Admin", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue({
        ...report,
        userId: "emp-2",
        reviews: [],
      });
      prisma.employeeProfile.findUnique.mockResolvedValue({
        userId: "emp-2",
        subAdminId: "other",
        reportingManagerId: "other",
      });

      await expect(
        service.getReportById("report-1", subAdmin),
      ).rejects.toThrow("cannot view this report");
    });
  });

  describe("final review fixes", () => {
    it("keeps the calendar date regardless of timezone", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);
      prisma.dailyReport.findFirst.mockResolvedValue(null);
      prisma.dailyReport.create.mockImplementation(
        async ({ data }: any) => ({ ...report, reportDate: data.reportDate }),
      );

      const result = await service.createDraft(
        { reportDate: "2026-12-10" },
        employee,
      );

      expect(result.reportDate).toEqual(new Date(2026, 11, 10));
    });

    it("should still submit when the notification fails", async () => {
      const draft = {
        ...report,
        status: DailyReportStatus.DRAFT,
        submittedAt: null,
      };
      prisma.dailyReport.findUnique.mockResolvedValue(draft);
      prisma.dailyReport.update.mockResolvedValue({
        ...draft,
        status: DailyReportStatus.SUBMITTED,
      });
      prisma.reportReview.create.mockResolvedValue({});
      prisma.employeeProfile.findUnique.mockResolvedValue({
        userId: "emp-1",
        reportingManagerId: "sub-1",
      });
      (notificationService.notifyUsers as jest.Mock).mockRejectedValue(
        new Error("notification service down"),
      );

      await expect(
        service.submitReport("report-1", employee),
      ).resolves.toBeDefined();
    });

    it("should reject another review while awaiting the employee's clarification response", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue({
        ...report,
        status: DailyReportStatus.SUBMITTED,
        reviews: [{ action: "CLARIFICATION_REQUESTED" }],
      });
      prisma.employeeProfile.findUnique.mockResolvedValue({
        userId: "emp-1",
        subAdminId: "sub-1",
        reportingManagerId: "sub-1",
      });

      await expect(
        service.reviewReport(
          "report-1",
          { action: "REVIEWED", comment: "ok" },
          subAdmin,
        ),
      ).rejects.toThrow("awaiting");
    });

    it("should reject editing a normally submitted report", async () => {
      prisma.dailyReport.findUnique.mockResolvedValue({
        ...report,
        status: DailyReportStatus.SUBMITTED,
        reviews: [],
      });

      await expect(
        service.updateDraft("report-1", { tasksWorkedOn: "x" }, employee),
      ).rejects.toThrow("Cannot modify");
    });

    it("neutralizes spreadsheet formulas in exported cells", async () => {
      jest.spyOn(service, "findAll").mockResolvedValue({
        reports: [
          {
            ...report,
            user: { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE },
            blockers: '=HYPERLINK("http://evil")',
          },
        ],
        total: 1,
        page: 1,
        limit: 10000,
      } as any);

      const { data } = await service.exportReports(admin, {});

      expect(data).toContain(`"'=HYPERLINK`);
    });
  });
});
