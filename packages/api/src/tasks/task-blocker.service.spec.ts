import { Test } from "@nestjs/testing";
import { TaskBlockerService } from "./task-blocker.service";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { NotificationService } from "../notifications/notification.service";
import { Role } from "@erp/shared";

describe("TaskBlockerService", () => {
  let service: TaskBlockerService;
  let prisma: typeof mockPrismaService;
  let notificationService: NotificationService;

  const admin = { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN, isActive: true };
  const subAdmin = { id: "sub-1", email: "sub@erp.test", role: Role.SUB_ADMIN, isActive: true };
  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE, isActive: true };
  const manager = { id: "mgr-1", email: "mgr@erp.test", role: Role.SUB_ADMIN, isActive: true };

  const task = {
    id: "task-1",
    taskIdentifier: "TASK-0001",
    title: "Fix login bug",
    status: "IN_PROGRESS",
    assigneeId: "emp-1",
    createdById: "admin-1",
    assignee: {
      id: "emp-1",
      email: "emp@erp.test",
      role: Role.EMPLOYEE,
      employeeProfile: { subAdminId: "sub-1", reportingManagerId: "sub-1" },
    },
    createdBy: { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN },
    blockers: [],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TaskBlockerService(
      mockPrismaService as unknown as PrismaService,
    );
    notificationService = new NotificationService(
      mockPrismaService as unknown as PrismaService,
      { sendNotification: jest.fn() } as any,
      { publish: jest.fn(), publishUnread: jest.fn() } as any,
      { sendToUser: jest.fn().mockResolvedValue({ sent: 0, removed: 0 }) } as any,
    );
    (service as any).notificationService = notificationService;
    prisma = mockPrismaService;
  });

  describe("blockTask", () => {
    it("should block a task with required blocker fields", async () => {
      prisma.task.findUnique.mockResolvedValue(task);
      prisma.taskBlocker.create.mockResolvedValue({
        id: "blocker-1",
        taskId: "task-1",
        reason: "Waiting on API",
        blockedByPerson: "api-team",
        description: "Need API docs",
        blockedDate: new Date(),
        resolvedDate: null,
      });
      prisma.task.update.mockResolvedValue({ ...task, status: "BLOCKED" });
      prisma.taskActivity.create.mockResolvedValue({});
      prisma.notification.create.mockResolvedValue({});

      const result = await service.blockTask(
        "task-1",
        {
          reason: "Waiting on API",
          blockedByPerson: "api-team",
          description: "Need API docs",
        },
        employee,
      );

      expect(prisma.taskBlocker.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            reason: "Waiting on API",
            blockedByPerson: "api-team",
            description: "Need API docs",
            taskId: "task-1",
          }),
        }),
      );
      expect(prisma.task.update).toHaveBeenCalledWith({
        where: { id: "task-1" },
        data: { status: "BLOCKED" },
      });
      expect(result.status).toBe("BLOCKED");
    });

    it("should reject missing blocker reason", async () => {
      prisma.task.findUnique.mockResolvedValue(task);

      await expect(
        service.blockTask("task-1", { reason: "", blockedByPerson: "x" }, employee),
      ).rejects.toThrow("blocker reason is required");
    });

    it("should reject missing blockedByPerson", async () => {
      prisma.task.findUnique.mockResolvedValue(task);

      await expect(
        service.blockTask("task-1", { reason: "waiting", blockedByPerson: "" }, employee),
      ).rejects.toThrow("blocked by person is required");
    });

    it("should not allow blocking an already blocked task", async () => {
      prisma.task.findUnique.mockResolvedValue({ ...task, status: "BLOCKED" });

      await expect(
        service.blockTask("task-1", { reason: "waiting", blockedByPerson: "x" }, employee),
      ).rejects.toThrow("already blocked");
    });

    it("should notify manager and responsible person on block", async () => {
      prisma.task.findUnique.mockResolvedValue(task);
      prisma.taskBlocker.create.mockResolvedValue({
        id: "blocker-1", taskId: "task-1", reason: "Waiting",
        blockedByPerson: "api-team", description: "", blockedDate: new Date(),
        resolvedDate: null,
      });
      prisma.task.update.mockResolvedValue({ ...task, status: "BLOCKED" });
      prisma.taskActivity.create.mockResolvedValue({});
      prisma.notification.create.mockResolvedValue({});

      await service.blockTask(
        "task-1",
        { reason: "Waiting", blockedByPerson: "api-team" },
        employee,
      );

      // The assignee blocked it themselves, so only the manager is notified.
      expect(prisma.notification.create).toHaveBeenCalledTimes(1);
      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: "sub-1",
            type: "TASK_BLOCKED",
          }),
        }),
      );
    });
  });

  describe("resolveBlocker", () => {
    const blocker = {
      id: "blocker-1",
      taskId: "task-1",
      reason: "Waiting",
      blockedByPerson: "api-team",
      description: "",
      blockedDate: new Date(),
      resolvedDate: null,
      resolvedById: null,
      task: {
        id: "task-1",
        title: "Fix login bug",
        assigneeId: "emp-1",
        createdById: "admin-1",
        assignee: {
          id: "emp-1",
          email: "emp@erp.test",
          role: Role.EMPLOYEE,
          employeeProfile: { reportingManagerId: "sub-1" },
        },
        createdBy: { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN },
      },
    };

    it("should resolve blocker and move task back to pending", async () => {
      prisma.taskBlocker.findFirst.mockResolvedValue(blocker);
      prisma.task.findUnique.mockResolvedValue(task);
      prisma.taskBlocker.update.mockResolvedValue({
        ...blocker,
        resolvedDate: new Date(),
        resolvedById: "emp-1",
      });
      prisma.task.update.mockResolvedValue({ ...task, status: "TODO" });
      prisma.taskActivity.create.mockResolvedValue({});
      prisma.notification.create.mockResolvedValue({});

      const result = await service.resolveBlocker("task-1", employee);

      expect(prisma.taskBlocker.update).toHaveBeenCalledWith({
        where: { id: "blocker-1" },
        data: expect.objectContaining({
          resolvedDate: expect.any(Date),
          resolvedById: "emp-1",
        }),
      });
      expect(prisma.task.update).toHaveBeenCalledWith({
        where: { id: "task-1" },
        data: { status: "TODO" },
      });
    });

    it("should reject resolving non-blocked task", async () => {
      prisma.taskBlocker.findFirst.mockResolvedValue(null);

      await expect(service.resolveBlocker("task-1", employee)).rejects.toThrow(
        "no active blocker",
      );
    });

    it("should notify assignee when blocker is resolved", async () => {
      prisma.taskBlocker.findFirst.mockResolvedValue(blocker);
      prisma.task.findUnique.mockResolvedValue(task);
      prisma.taskBlocker.update.mockResolvedValue({
        ...blocker,
        resolvedDate: new Date(),
        resolvedById: "emp-1",
      });
      prisma.task.update.mockResolvedValue({ ...task, status: "TODO" });
      prisma.taskActivity.create.mockResolvedValue({});
      prisma.notification.create.mockResolvedValue({});

      // A manager resolves it: the assignee (not the actor) is notified.
      await service.resolveBlocker("task-1", subAdmin);

      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: "emp-1",
            type: "BLOCKER_RESOLVED",
          }),
        }),
      );
    });
  });

  describe("blocker rules", () => {
    it("lets an Admin resolve a blocker on a task they did not create", async () => {
      prisma.taskBlocker.findFirst.mockResolvedValue({
        id: "blocker-1",
        task: { ...task, createdById: "other", status: "BLOCKED" },
      });
      prisma.task.update.mockResolvedValue({ ...task, status: "TODO" });
      await expect(service.resolveBlocker("task-1", admin)).resolves.toBeDefined();
    });

    it("refuses to block a completed task", async () => {
      prisma.task.findUnique.mockResolvedValue({ ...task, status: "COMPLETED" });
      await expect(
        service.blockTask("task-1", { reason: "r", blockedByPerson: "p" }, admin),
      ).rejects.toThrow("completed");
    });
  });
});
