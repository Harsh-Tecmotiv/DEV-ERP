import { Test } from "@nestjs/testing";
import { DashboardService } from "../dashboard/dashboard.service";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { Role, TaskStatus, DailyReportStatus } from "@erp/shared";

describe("DashboardService", () => {
  let service: DashboardService;
  let prisma: typeof mockPrismaService;

  const admin = { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN, isActive: true };
  const subAdmin = { id: "sub-1", email: "sub@erp.test", role: Role.SUB_ADMIN, isActive: true };
  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE, isActive: true };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new DashboardService(mockPrismaService as unknown as PrismaService);
    prisma = mockPrismaService;
  });

  describe("getAdminStats", () => {
    it("returns aggregated org-wide stats", async () => {
      prisma.user.count
        .mockResolvedValueOnce(10) // totalUsers
        .mockResolvedValueOnce(8)  // totalEmployees
        .mockResolvedValueOnce(2)  // totalSubAdmins
        .mockResolvedValueOnce(8); // activeEmployees
      prisma.task.count
        .mockResolvedValueOnce(25) // totalTasks
        .mockResolvedValueOnce(5)  // pendingTasks
        .mockResolvedValueOnce(10) // inProgressTasks
        .mockResolvedValueOnce(7)  // completedTasks
        .mockResolvedValueOnce(3); // blockedTasks
      prisma.dailyReport.count
        .mockResolvedValueOnce(5) // submittedReports
        .mockResolvedValueOnce(2); // draftReports
      prisma.user.findMany.mockResolvedValue([
        { id: "emp-1", email: "emp1@erp.test", _count: { assignedTasks: 3, dailyReports: 2 } },
      ]);
      prisma.task.findMany.mockResolvedValue([
        { id: "task-1", title: "Task 1", assignee: { email: "emp1@erp.test" }, dueDate: new Date() },
      ]);

      const result = await service.getAdminStats();

      expect(result.totalEmployees).toBe(8);
      expect(result.totalSubAdmins).toBe(2);
      expect(result.activeEmployees).toBe(8);
      expect(result.pendingTasks).toBe(5);
      expect(result.completedTasks).toBe(7);
      expect(result.blockedTasks).toBe(3);
      expect(result.dailyReportsSubmitted).toBe(5);
      expect(result.dailyReportsPending).toBe(2);
      expect(result.pendingTasks).toBeDefined();
      expect(result.completedTasks).toBeDefined();
      expect(result.blockedTasks).toBeDefined();
      expect(result.dailyReportsSubmitted).toBeDefined();
      expect(result.dailyReportsPending).toBeDefined();
      expect(Array.isArray(result.employeeProgress)).toBe(true);
      expect(Array.isArray(result.upcomingDeadlines)).toBe(true);
    });
  });

  describe("getSubAdminStats - team scope", () => {
    it("returns stats only for the sub-admin's team", async () => {
      const teamProfiles = [
        { id: "p-1", userId: "emp-1", subAdminId: "sub-1", user: { id: "emp-1", email: "emp1@erp.test" } },
      ];
      prisma.employeeProfile.findMany.mockResolvedValue(teamProfiles);
      prisma.task.count.mockResolvedValue(12);
      prisma.dailyReport.count.mockResolvedValue(4);
      prisma.user.findMany.mockResolvedValue([
        { id: "emp-1", email: "emp1@erp.test", _count: { assignedTasks: 3, dailyReports: 2 } },
      ]);
      prisma.task.findMany.mockResolvedValue([]);

      const result = await service.getSubAdminStats("sub-1");

      expect(prisma.employeeProfile.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [{ subAdminId: "sub-1" }, { reportingManagerId: "sub-1" }],
          },
        }),
      );
      expect(result.assignedEmployeeCount).toBe(1);
      expect(result.teamTaskStatistics.total).toBe(12);
    });
  });

  describe("getEmployeeStats - personal scope", () => {
    it("returns stats only for the employee", async () => {
      prisma.task.count.mockResolvedValue(4);
      prisma.dailyReport.count.mockResolvedValue(2);
      prisma.task.findMany.mockResolvedValue([]);
      prisma.dailyReport.findMany.mockResolvedValue([]);

      const result = await service.getEmployeeStats("emp-1");

      expect(prisma.task.count).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ assigneeId: "emp-1" }),
        }),
      );
      expect(result.myTasks).toBe(4);
      expect(Array.isArray(result.todaysPriorities)).toBe(true);
      expect(Array.isArray(result.upcomingDeadlines)).toBe(true);
      expect(Array.isArray(result.recentNotifications)).toBe(true);
    });
  });
});
