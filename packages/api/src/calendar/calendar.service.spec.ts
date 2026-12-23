import { ForbiddenException } from "@nestjs/common";
import { Role } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { CalendarService } from "./calendar.service";

describe("CalendarService", () => {
  let service: CalendarService;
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

  const baseTask = {
    id: "t1",
    taskIdentifier: "TASK-0001",
    title: "Fix login",
    status: "TODO",
    priority: "HIGH",
    startDate: null,
    dueDate: new Date(2026, 11, 10, 12),
    completedAt: null,
    assignee: { id: "emp-1", email: "emp@erp.test" },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = mockPrismaService;
    prisma.task.findMany.mockResolvedValue([]);
    prisma.user.findMany.mockResolvedValue([]);
    prisma.employeeProfile.findMany.mockResolvedValue([]);
    prisma.employeeProfile.findUnique.mockResolvedValue(null);
    service = new CalendarService(mockPrismaService as unknown as PrismaService);
  });

  describe("organisation time zone", () => {
    afterEach(() => jest.useRealTimers());

    it("decides what is overdue by the organisation's day, not the server's", async () => {
      // 01:30 on 11 December in India, still the 10th in UTC
      jest.useFakeTimers().setSystemTime(new Date("2026-12-10T20:00:00Z"));
      prisma.systemSetting.findUnique.mockResolvedValue({ value: "Asia/Kolkata" });
      prisma.task.findMany.mockResolvedValue([
        { id: "t1", title: "T", status: "TODO", dueDate: new Date("2026-12-10T00:00:00Z") },
      ]);

      const result = await service.getCalendar(admin, { view: "month" });

      expect(result.summary.overdue).toBe(1);
    });
  });

  describe("workload hours", () => {
    it("shares a task's estimate over the days it spans", async () => {
      prisma.user.findMany.mockResolvedValue([{ id: "emp-1", email: "emp@erp.test" }]);
      prisma.task.findMany.mockResolvedValue([
        {
          id: "t1",
          title: "Two weeks",
          assigneeId: "emp-1",
          startDate: new Date("2026-12-01T00:00:00Z"),
          dueDate: new Date("2026-12-10T00:00:00Z"),
          estimatedEffort: 20,
        },
      ]);

      const result = await service.getWorkload(admin, {
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      });

      expect(result.employees[0].peakDay?.effortHours).toBe(2);
      expect(result.employees[0].overloaded).toBe(false);
    });
  });

  describe("range resolution", () => {
    it("expands a month anchor to the full month", async () => {
      const result = await service.getCalendar(admin, {
        view: "month",
        date: "2026-12-10",
      });

      const where = prisma.task.findMany.mock.calls[0][0].where;
      const dueClause = where.OR.find((c: any) => c.dueDate);
      expect(dueClause.dueDate.gte).toEqual(new Date(Date.UTC(2026, 11, 1)));
      expect(dueClause.dueDate.lt).toEqual(new Date(Date.UTC(2027, 0, 1)));
      expect(result.range).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    });

    it("expands a week anchor from Monday to Sunday", async () => {
      await service.getCalendar(admin, { view: "week", date: "2026-12-10" });

      const where = prisma.task.findMany.mock.calls[0][0].where;
      const dueClause = where.OR.find((c: any) => c.dueDate);
      // 2026-12-10 is a Thursday; the week starts Monday 2026-12-07.
      expect(dueClause.dueDate.gte).toEqual(new Date(Date.UTC(2026, 11, 7)));
      expect(dueClause.dueDate.lt).toEqual(new Date(Date.UTC(2026, 11, 14)));
    });

    it("expands a day anchor to that single day", async () => {
      const result = await service.getCalendar(admin, {
        view: "day",
        date: "2026-12-10",
      });

      const where = prisma.task.findMany.mock.calls[0][0].where;
      const dueClause = where.OR.find((c: any) => c.dueDate);
      expect(dueClause.dueDate.gte).toEqual(new Date(Date.UTC(2026, 11, 10)));
      expect(dueClause.dueDate.lt).toEqual(new Date(Date.UTC(2026, 11, 11)));
      expect(result.range).toEqual({ start: "2026-12-10", end: "2026-12-10" });
    });

    it("prefers explicit startDate/endDate over the view", async () => {
      await service.getCalendar(admin, {
        view: "month",
        startDate: "2026-11-05",
        endDate: "2026-11-08",
      });

      const where = prisma.task.findMany.mock.calls[0][0].where;
      const dueClause = where.OR.find((c: any) => c.dueDate);
      expect(dueClause.dueDate.gte).toEqual(new Date(Date.UTC(2026, 10, 5)));
      expect(dueClause.dueDate.lt).toEqual(new Date(Date.UTC(2026, 10, 9)));
    });
  });

  describe("organizational scope", () => {
    it("ignores a foreign assigneeId for an Employee", async () => {
      await service.getCalendar(employee, { assigneeId: "emp-2" });

      expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toBe(
        employee.id,
      );
    });

    it("throws Forbidden when a Sub-Admin filters a non-team employee", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);

      await expect(
        service.getCalendar(subAdmin, { assigneeId: "emp-9" }),
      ).rejects.toThrow(ForbiddenException);
    });

    it("allows a Sub-Admin to filter an in-team employee", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);

      await service.getCalendar(subAdmin, { assigneeId: "emp-1" });

      expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toEqual({
        in: ["emp-1"],
      });
    });

    it("resolves an Admin subAdminId filter to that team's user ids", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([
        { userId: "emp-1" },
        { userId: "emp-2" },
      ]);

      await service.getCalendar(admin, { subAdminId: "sub-1" });

      expect(prisma.employeeProfile.findMany).toHaveBeenCalledWith({
        where: { subAdminId: "sub-1" },
        select: { userId: true },
      });
      expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toEqual({
        in: ["emp-1", "emp-2"],
      });
    });

    it("passes status and priority filters to the task query", async () => {
      await service.getCalendar(admin, { status: "IN_PROGRESS", priority: "HIGH" });

      const where = prisma.task.findMany.mock.calls[0][0].where;
      expect(where.status).toBe("IN_PROGRESS");
      expect(where.priority).toBe("HIGH");
    });
  });

  describe("entries", () => {
    it("maps tasks to TASK entries with an overdue flag", async () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      prisma.task.findMany.mockResolvedValueOnce([
        { ...baseTask, dueDate: yesterday },
      ]);

      const { entries } = await service.getCalendar(employee);

      expect(entries).toContainEqual(
        expect.objectContaining({
          kind: "TASK",
          id: "t1",
          href: "/tasks/t1",
          taskIdentifier: "TASK-0001",
          overdue: true,
        }),
      );
    });

    it("does not mark a completed task overdue", async () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      prisma.task.findMany.mockResolvedValueOnce([
        { ...baseTask, dueDate: yesterday, status: "COMPLETED", completedAt: yesterday },
      ]);

      const { entries } = await service.getCalendar(employee);

      expect(entries.find((e) => e.id === "t1")?.overdue).toBe(false);
    });

    it("returns the next due tasks as upcoming, ordered by due date", async () => {
      prisma.task.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          { ...baseTask, id: "t2", dueDate: new Date(2026, 11, 12) },
          { ...baseTask, id: "t3", dueDate: new Date(2026, 11, 15) },
        ]);

      const { upcoming } = await service.getCalendar(admin);

      expect(upcoming).toHaveLength(2);
      expect(upcoming[0].due! <= upcoming[1].due!).toBe(true);
    });

    it("summarizes counts", async () => {
      const today = new Date();
      const todayNoon = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
        12,
      );
      const yesterday = new Date(todayNoon);
      yesterday.setDate(yesterday.getDate() - 1);

      prisma.task.findMany.mockResolvedValueOnce([
        { ...baseTask, id: "t-today", dueDate: todayNoon, status: "TODO" },
        { ...baseTask, id: "t-late", dueDate: yesterday, status: "IN_PROGRESS" },
        {
          ...baseTask,
          id: "t-done",
          dueDate: todayNoon,
          status: "COMPLETED",
          completedAt: todayNoon,
        },
      ]);

      const { summary } = await service.getCalendar(employee);

      expect(summary).toEqual({
        totalTasks: 3,
        completed: 1,
        overdue: 1,
        dueToday: 1,
      });
    });
  });

  describe("workload", () => {
    const openTask = (overrides: any = {}) => ({
      id: "a",
      title: "A",
      assigneeId: "emp-1",
      status: "TODO",
      startDate: new Date(2026, 11, 3),
      dueDate: new Date(2026, 11, 3),
      estimatedEffort: 4,
      ...overrides,
    });

    it("flags a day as overloaded above 8 effort hours", async () => {
      prisma.user.findMany.mockResolvedValue([
        { id: "emp-1", email: "emp@erp.test" },
      ]);
      prisma.task.findMany.mockResolvedValue([
        openTask({ id: "a" }),
        openTask({ id: "b" }),
        openTask({ id: "c" }),
      ]);

      const result = await service.getWorkload(admin, {
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      });

      expect(result.employees[0].overloaded).toBe(true);
      expect(result.employees[0].peakDay).toEqual(
        expect.objectContaining({ effortHours: 12, taskCount: 3 }),
      );
    });

    it("detects overlapping assignments for the same employee", async () => {
      prisma.user.findMany.mockResolvedValue([
        { id: "emp-1", email: "emp@erp.test" },
      ]);
      prisma.task.findMany.mockResolvedValue([
        openTask({
          id: "a",
          title: "A",
          startDate: new Date(2026, 11, 1),
          dueDate: new Date(2026, 11, 5),
        }),
        openTask({
          id: "b",
          title: "B",
          startDate: new Date(2026, 11, 4),
          dueDate: new Date(2026, 11, 8),
        }),
      ]);

      const result = await service.getWorkload(admin, {
        startDate: "2026-12-01",
        endDate: "2026-12-31",
      });

      expect(result.employees[0].overlapping).toEqual([
        { taskIds: ["a", "b"], titles: ["A", "B"] },
      ]);
    });

    it("scopes workload to a Sub-Admin's team", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);

      await service.getWorkload(subAdmin);

      expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toEqual({
        in: ["emp-1"],
      });
    });

    it("returns only the current employee's workload for an Employee", async () => {
      await service.getWorkload(employee, { assigneeId: "emp-2" });

      expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toBe(
        employee.id,
      );
    });
  });
});
