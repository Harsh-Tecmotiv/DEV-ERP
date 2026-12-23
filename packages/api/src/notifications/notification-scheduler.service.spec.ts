import { NotificationSchedulerService } from "./notification-scheduler.service";
import { NotificationService } from "./notification.service";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";

describe("NotificationSchedulerService", () => {
  let service: NotificationSchedulerService;
  let prisma: typeof mockPrismaService;
  let notificationService: NotificationService;

  const now = new Date("2026-12-10T09:00:00Z");

  const task = {
    id: "task-1",
    taskIdentifier: "TASK-0001",
    title: "Fix login bug",
    status: "IN_PROGRESS",
    assigneeId: "emp-1",
    dueDate: new Date("2026-12-10T00:00:00Z"),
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
    (prisma as any).subtask = { findMany: jest.fn().mockResolvedValue([]) };
  });

  it("queries only incomplete tasks due today or tomorrow", async () => {
    prisma.task.findMany.mockResolvedValue([]);

    await service.checkApproachingDeadlines(now);

    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { not: "COMPLETED" },
          dueDate: {
            gte: new Date("2026-12-10T00:00:00Z"),
            lte: new Date("2026-12-11T00:00:00Z"),
          },
        }),
      }),
    );
  });

  it("notifies the assignee and their manager with one dedupe key per deadline and user", async () => {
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

  it("reminds about subtasks and links to their task", async () => {
    prisma.task.findMany.mockResolvedValue([]);
    (prisma as any).subtask.findMany.mockResolvedValue([
      { ...task, id: "sub-task-1", subtaskIdentifier: "SUB-0001", taskId: "task-1" },
    ]);

    await service.checkApproachingDeadlines(now);

    expect(notificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        link: "/tasks/task-1",
        dedupeKey: "SUBTASK_DUE:sub-task-1:2026-12-10:emp-1",
      }),
    );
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
      subtask: { findMany: jest.fn().mockResolvedValue([]) },
      systemSetting: { findUnique: jest.fn() },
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
