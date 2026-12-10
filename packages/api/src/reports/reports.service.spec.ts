import { ForbiddenException } from "@nestjs/common";
import { Role } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { ReportsService } from "./reports.service";

describe("ReportsService", () => {
  let service: ReportsService;
  let prisma: typeof mockPrismaService;

  const admin = {
    id: "admin-1",
    email: "admin@erp.test",
    role: Role.ADMIN,
    isActive: true,
  };
  const subAdmin = {
    id: "sub-1",
    email: "sub@erp.test",
    role: Role.SUB_ADMIN,
    isActive: true,
  };
  const employee = {
    id: "emp-1",
    email: "emp@erp.test",
    role: Role.EMPLOYEE,
    isActive: true,
  };

  const task = (overrides: any = {}) => ({
    id: "t1",
    taskIdentifier: "TASK-0001",
    title: "Task",
    status: "TODO",
    priority: "MEDIUM",
    assigneeId: "emp-1",
    createdById: "admin-1",
    assignee: { id: "emp-1", email: "emp@erp.test" },
    startDate: null,
    dueDate: null,
    completedAt: null,
    createdAt: new Date(2026, 11, 1),
    estimatedEffort: null,
    blockers: [],
    ...overrides,
  });

  const range = { startDate: "2026-12-01", endDate: "2026-12-10" };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = mockPrismaService;
    prisma.task.findMany.mockResolvedValue([]);
    prisma.dailyReport.findMany.mockResolvedValue([]);
    prisma.user.findMany.mockResolvedValue([]);
    prisma.employeeProfile.findMany.mockResolvedValue([]);
    prisma.employeeProfile.findUnique.mockResolvedValue(null);
    service = new ReportsService(mockPrismaService as unknown as PrismaService);
  });

  describe("organizational scope", () => {
    it("scopes an Employee to themselves and ignores a foreign assigneeId", async () => {
      await service.getOverview(employee, "org", { assigneeId: "emp-2" });

      expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toBe(
        "emp-1",
      );
    });

    it("throws Forbidden for a Sub-Admin filtering a non-team employee", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);

      await expect(
        service.getOverview(subAdmin, "team", { assigneeId: "emp-9" }),
      ).rejects.toThrow(ForbiddenException);
    });

    it("throws Forbidden for a Sub-Admin filtering another team", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);

      await expect(
        service.getOverview(subAdmin, "team", { subAdminId: "sub-2" }),
      ).rejects.toThrow(ForbiddenException);
    });

    it("scopes a Sub-Admin to their team", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);

      await service.getOverview(subAdmin, "team");

      expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toEqual({
        in: ["emp-1"],
      });
    });

    it("resolves an Admin subAdminId filter to that team", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([
        { userId: "emp-1" },
        { userId: "emp-2" },
      ]);

      await service.getOverview(admin, "org", { subAdminId: "sub-1" });

      expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toEqual({
        in: ["emp-1", "emp-2"],
      });
    });
  });

  describe("aggregation", () => {
    it("summarizes completed, pending, blocked and overdue tasks", async () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      prisma.task.findMany.mockResolvedValue([
        task({ id: "a", status: "COMPLETED", completedAt: new Date() }),
        task({ id: "b", status: "TODO" }),
        task({ id: "c", status: "BLOCKED" }),
        task({ id: "d", status: "TODO", dueDate: yesterday }),
      ]);

      const result = await service.getOverview(admin, "org", range);

      expect(result.summary).toEqual(
        expect.objectContaining({
          totalTasks: 4,
          completed: 1,
          blocked: 1,
          overdue: 1,
          completionRate: 25,
        }),
      );
    });

    it("computes per-employee compliance from submitted reports over working days", async () => {
      prisma.user.findMany.mockResolvedValue([
        { id: "emp-1", email: "emp@erp.test" },
      ]);
      prisma.dailyReport.findMany.mockResolvedValue([
        { id: "r1", userId: "emp-1", status: "SUBMITTED", reportDate: new Date(2026, 11, 7) },
        { id: "r2", userId: "emp-1", status: "REVIEWED", reportDate: new Date(2026, 11, 8) },
      ]);

      // 2026-12-07 .. 2026-12-11 = 5 working days (Mon-Fri)
      const result = await service.getOverview(admin, "org", {
        startDate: "2026-12-07",
        endDate: "2026-12-11",
      });

      expect(result.employees[0].complianceRate).toBe(40);
    });

    it("groups a completion trend by day", async () => {
      prisma.task.findMany.mockResolvedValue([
        task({
          id: "a",
          status: "COMPLETED",
          completedAt: new Date(2026, 11, 2, 12),
        }),
      ]);

      const result = await service.getOverview(admin, "org", range);

      expect(result.completionTrend).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ date: "2026-12-02", completed: 1 }),
        ]),
      );
    });

    it("lists blocked and overdue tasks with context", async () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      prisma.task.findMany.mockResolvedValue([
        task({
          id: "a",
          taskIdentifier: "TASK-0003",
          status: "BLOCKED",
          blockers: [
            { reason: "Waiting on API", blockedDate: new Date(2026, 11, 2) },
          ],
        }),
        task({
          id: "b",
          priority: "HIGH",
          dueDate: yesterday,
          status: "TODO",
        }),
      ]);

      const result = await service.getOverview(admin, "org", range);

      expect(result.blockedTasks[0]).toEqual(
        expect.objectContaining({
          taskIdentifier: "TASK-0003",
          reason: "Waiting on API",
        }),
      );
      expect(result.overdueTasks[0]).toEqual(
        expect.objectContaining({ priority: "HIGH" }),
      );
    });

    it("builds Sub-Admin rollups for the organization scope", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([
        {
          userId: "emp-1",
          subAdminId: "sub-1",
          subAdmin: { id: "sub-1", email: "sub@erp.test" },
        },
        {
          userId: "emp-2",
          subAdminId: "sub-1",
          subAdmin: { id: "sub-1", email: "sub@erp.test" },
        },
      ]);
      prisma.user.findMany.mockResolvedValue([
        { id: "emp-1", email: "emp@erp.test" },
        { id: "emp-2", email: "emp2@erp.test" },
      ]);

      const result = await service.getOverview(admin, "org", range);

      expect(result.subAdmins).toEqual([
        expect.objectContaining({
          subAdminId: "sub-1",
          email: "sub@erp.test",
          teamSize: 2,
        }),
      ]);
    });
  });

  describe("analytics", () => {
    it("derives chart series from the same scoped overview", async () => {
      prisma.user.findMany.mockResolvedValue([
        { id: "emp-1", email: "emp@erp.test" },
      ]);
      prisma.task.findMany.mockResolvedValue([
        task({ id: "a", status: "TODO" }),
        task({ id: "b", status: "IN_PROGRESS" }),
      ]);

      const result = await service.getAnalytics(admin, "org", range);

      expect(result.taskDistribution).toEqual(
        expect.arrayContaining([{ name: "TODO", value: 1 }]),
      );
      expect(result.employeeWorkload[0]).toEqual(
        expect.objectContaining({ email: "emp@erp.test", openTasks: 2 }),
      );
      expect(result.contextNote).toMatch(/not productivity/i);
    });
  });
});
