import { NotificationSchedulerService } from "./notification-scheduler.service";
import { NotificationService } from "./notification.service";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";

describe("NotificationSchedulerService", () => {
  let service: NotificationSchedulerService;
  let prisma: typeof mockPrismaService;
  let notificationService: NotificationService;

  const now = new Date(2026, 11, 10, 9, 0, 0);

  const task = {
    id: "task-1",
    taskIdentifier: "TASK-0001",
    title: "Fix login bug",
    status: "IN_PROGRESS",
    assigneeId: "emp-1",
    dueDate: new Date(2026, 11, 10, 15, 0, 0),
    assignee: {
      id: "emp-1",
      email: "emp@erp.test",
      employeeProfile: {
        subAdminId: "sub-1",
        reportingManagerId: "sub-1",
      },
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    notificationService = {
      createNotification: jest.fn().mockResolvedValue({}),
    } as unknown as NotificationService;
    service = new NotificationSchedulerService(
      mockPrismaService as unknown as PrismaService,
      notificationService,
    );
    prisma = mockPrismaService;
  });

  it("queries only incomplete tasks due within the next day", async () => {
    prisma.task.findMany.mockResolvedValue([]);

    await service.checkApproachingDeadlines(now);

    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { not: "COMPLETED" },
          dueDate: { gte: now, lte: new Date(now.getTime() + 86400000) },
        }),
      }),
    );
  });

  it("notifies the assignee and their manager with a per-day, per-user dedupe key", async () => {
    prisma.task.findMany.mockResolvedValue([task]);

    const result = await service.checkApproachingDeadlines(now);

    expect(notificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "emp-1",
        type: "TASK_DUE_SOON",
        category: "TASK",
        dedupeKey: "TASK_DUE:task-1:2026-12-10:emp-1",
      }),
    );
    expect(notificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "sub-1",
        dedupeKey: "TASK_DUE:task-1:2026-12-10:sub-1",
      }),
    );
    expect(result.notified).toBe(2);
  });

  it("counts suppressed duplicates as skipped", async () => {
    prisma.task.findMany.mockResolvedValue([task]);
    (notificationService.createNotification as jest.Mock).mockResolvedValue(
      null,
    );

    const result = await service.checkApproachingDeadlines(now);

    expect(result).toEqual({ notified: 0, skipped: 2 });
  });

  it("skips archived projects, deactivated assignees and deactivated managers", async () => {
    const prisma = {
      task: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "t1",
            title: "T",
            taskIdentifier: "TASK-0001",
            dueDate: new Date(),
            assigneeId: "emp-1",
            assignee: {
              employeeProfile: {
                reportingManagerId: "gone",
                reportingManager: { isActive: false },
                subAdminId: null,
              },
            },
          },
        ]),
      },
    };
    const notifications = { createNotification: jest.fn().mockResolvedValue({}) };
    const scheduler = new NotificationSchedulerService(
      prisma as any,
      notifications as any,
    );

    await scheduler.checkApproachingDeadlines();

    const where = prisma.task.findMany.mock.calls[0][0].where;
    expect(where.project).toEqual({ status: { not: "ARCHIVED" } });
    expect(where.assignee).toEqual({ isActive: true });
    expect(notifications.createNotification.mock.calls.map((c) => c[0].userId)).toEqual([
      "emp-1",
    ]);
  });
});
