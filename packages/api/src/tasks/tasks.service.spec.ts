import { ForbiddenException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { TasksService } from "../tasks/tasks.service";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "../notifications/notification.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { Role, TaskStatus, TaskPriority } from "@erp/shared";

describe("TasksService", () => {
  let service: TasksService;
  let prisma: typeof mockPrismaService;
  let notificationService: NotificationService;

  const admin = { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN, isActive: true };
  const subAdmin = { id: "sub-1", email: "sub@erp.test", role: Role.SUB_ADMIN, isActive: true };
  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE, isActive: true };

  const task = {
    id: "task-1",
    title: "Fix login bug",
    description: "Login fails on Safari",
    status: TaskStatus.IN_PROGRESS,
    priority: TaskPriority.HIGH,
    assigneeId: "emp-1",
    createdById: "admin-1",
    dueDate: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    notificationService = {
      createNotification: jest.fn().mockResolvedValue({}),
      notifyUsers: jest.fn().mockResolvedValue(0),
      getManagerIdsForEmployee: jest.fn().mockResolvedValue([]),
      getAdminIds: jest.fn().mockResolvedValue(["admin-1"]),
    } as unknown as NotificationService;
    service = new TasksService(
      mockPrismaService as unknown as PrismaService,
      notificationService,
    );
    prisma = mockPrismaService;
  });

  describe("findAll - organizational scope", () => {
    it("Admin sees all tasks", async () => {
      prisma.task.findMany.mockResolvedValue([task]);
      prisma.task.count.mockResolvedValue(1);

      const result = await service.findAll(admin, {});

      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
      expect(result.tasks.length).toBe(1);
    });

    it("Sub-Admin sees only tasks of their team members", async () => {
      prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);
      prisma.task.findMany.mockResolvedValue([task]);
      prisma.task.count.mockResolvedValue(1);

      const result = await service.findAll(subAdmin, {
        assigneeIds: ["emp-1", "outsider-1"],
      });

      expect(prisma.task.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            assigneeId: { in: ["emp-1"] },
          }),
        }),
      );
      expect(result.tasks.length).toBe(1);
    });

    it("Employee sees only their own tasks", async () => {
      prisma.task.findMany.mockResolvedValue([task]);
      prisma.task.count.mockResolvedValue(1);

      const result = await service.findAll(employee, {
        assigneeIds: ["emp-1"],
      });

      expect(result.tasks.length).toBe(1);
    });

    it("denies getActivities for an unrelated employee", async () => {
      prisma.task.findUnique.mockResolvedValue({
        ...task,
        assigneeId: "other-emp",
        createdById: "admin-1",
      });

      await expect(service.getActivities("task-1", employee)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe("create - permissions", () => {
    it("allows creating a task and assigning to team member", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);
      prisma.task.create.mockResolvedValue(task);

      const result = await service.create(
        {
          projectId: "proj-1",
          title: "New task",
          assigneeId: "emp-1",
          priority: TaskPriority.MEDIUM,
        },
        admin,
      );

      expect(prisma.task.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ title: "New task", assigneeId: "emp-1" }),
        }),
      );
      expect(result.title).toBe("Fix login bug");
    });

    it("rejects assigning a task to a user outside Sub-Admin's team", async () => {
      const outsider = { ...employee, id: "emp-2" };
      prisma.user.findUnique.mockResolvedValue(outsider);

      await expect(
        service.create(
          { projectId: "proj-1", title: "Task", assigneeId: "emp-2" },
          subAdmin,
        ),
      ).rejects.toThrow("not in your team");
    });
  });

  describe("update - status transitions", () => {
    it("allows assignee to update their own task", async () => {
      const ownTask = { ...task, assigneeId: "emp-1" };
      prisma.task.findUnique.mockResolvedValue(ownTask);
      prisma.task.update.mockResolvedValue({ ...ownTask, status: TaskStatus.COMPLETED });

      const result = await service.update("task-1", { status: TaskStatus.COMPLETED }, employee);

      expect(result.status).toBe(TaskStatus.COMPLETED);
    });

    it("rejects employee updating another employee's task", async () => {
      const otherTask = { ...task, assigneeId: "emp-2" };
      prisma.task.findUnique.mockResolvedValue(otherTask);

      await expect(
        service.update("task-1", { status: TaskStatus.COMPLETED }, employee),
      ).rejects.toThrow("You cannot access this task");
    });
  });

  describe("notifications", () => {
    it("notifies the assignee when a task is assigned", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);
      prisma.task.create.mockResolvedValue({
        ...task,
        assignee: { id: "emp-1", email: "emp@erp.test" },
      });

      await service.create({ projectId: "proj-1", title: "New task", assigneeId: "emp-1" }, admin);

      expect(notificationService.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "emp-1",
          type: "TASK_ASSIGNED",
          category: "TASK",
        }),
      );
    });

    it("notifies the old and new assignee on reassignment", async () => {
      const existing = { ...task, assigneeId: "emp-1" };
      prisma.task.findUnique.mockResolvedValue(existing);
      prisma.user.findUnique.mockResolvedValue({
        ...employee,
        id: "emp-2",
        employeeProfile: {},
      });
      prisma.task.update.mockResolvedValue({
        ...existing,
        assigneeId: "emp-2",
        assignee: { id: "emp-2", email: "emp2@erp.test" },
      });

      await service.update("task-1", { assigneeId: "emp-2" }, admin);

      // The old assignee loses access, so they are sent to the task list.
      expect(notificationService.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "emp-1",
          type: "TASK_REASSIGNED",
          link: "/tasks",
        }),
      );
      // The new assignee can open the task itself.
      expect(notificationService.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "emp-2",
          type: "TASK_REASSIGNED",
          link: "/tasks/task-1",
        }),
      );
    });

    it("notifies the creator on completion and excludes the actor", async () => {
      const ownTask = {
        ...task,
        assigneeId: "emp-1",
        createdById: "admin-1",
      };
      prisma.task.findUnique.mockResolvedValue(ownTask);
      prisma.task.update.mockResolvedValue({
        ...ownTask,
        status: TaskStatus.COMPLETED,
      });
      (notificationService.getManagerIdsForEmployee as jest.Mock).mockResolvedValue([
        "sub-1",
      ]);

      await service.update(
        "task-1",
        { status: TaskStatus.COMPLETED },
        employee,
      );

      const [recipients, payload] = (
        notificationService.notifyUsers as jest.Mock
      ).mock.calls[0];
      expect(recipients).toEqual(expect.arrayContaining(["admin-1", "sub-1"]));
      expect(recipients).not.toContain("emp-1");
      expect(payload).toEqual(
        expect.objectContaining({
          type: "TASK_COMPLETED",
          content: expect.stringContaining("emp@erp.test"),
        }),
      );
    });
  });

  describe("scheduling", () => {
    it("persists startDate changes", async () => {
      const existing = {
        ...task,
        assigneeId: "emp-1",
        startDate: null,
        dueDate: new Date("2026-12-05T00:00:00.000Z"),
      };
      prisma.task.findUnique.mockResolvedValue(existing);
      prisma.task.update.mockResolvedValue({
        ...existing,
        startDate: new Date("2026-12-01T00:00:00.000Z"),
      });

      await service.update(
        "task-1",
        { startDate: "2026-12-01T00:00:00.000Z" },
        admin,
      );

      expect(prisma.task.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            startDate: new Date("2026-12-01T00:00:00.000Z"),
          }),
        }),
      );
    });

    it("notifies the assignee when the deadline changes", async () => {
      const existing = {
        ...task,
        taskIdentifier: "TASK-0001",
        assigneeId: "emp-1",
        dueDate: new Date("2026-12-05T00:00:00.000Z"),
      };
      prisma.task.findUnique.mockResolvedValue(existing);
      prisma.task.update.mockResolvedValue({
        ...existing,
        dueDate: new Date("2026-12-10T00:00:00.000Z"),
        assignee: { id: "emp-1", email: "emp@erp.test" },
      });

      await service.update(
        "task-1",
        { dueDate: "2026-12-10T00:00:00.000Z" },
        admin,
      );

      expect(notificationService.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "emp-1",
          type: "TASK_DEADLINE_CHANGED",
          category: "TASK",
          link: "/tasks/task-1",
        }),
      );
    });

    it("does not notify the assignee about their own deadline change", async () => {
      const existing = {
        ...task,
        taskIdentifier: "TASK-0001",
        assigneeId: "admin-1",
        dueDate: new Date("2026-12-05T00:00:00.000Z"),
      };
      prisma.task.findUnique.mockResolvedValue(existing);
      prisma.task.update.mockResolvedValue({
        ...existing,
        dueDate: new Date("2026-12-10T00:00:00.000Z"),
      });

      await service.update(
        "task-1",
        { dueDate: "2026-12-10T00:00:00.000Z" },
        admin,
      );

      expect(notificationService.createNotification).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: "TASK_DEADLINE_CHANGED" }),
      );
    });

    it("allows a Sub-Admin to reschedule a team member's task", async () => {
      const existing = {
        ...task,
        assigneeId: "emp-1",
        dueDate: new Date("2026-12-05T00:00:00.000Z"),
      };
      prisma.task.findUnique.mockResolvedValue(existing);
      prisma.employeeProfile.findUnique.mockResolvedValue({
        userId: "emp-1",
        subAdminId: "sub-1",
      });
      prisma.task.update.mockResolvedValue({
        ...existing,
        dueDate: new Date("2026-12-12T00:00:00.000Z"),
        assignee: { id: "emp-1", email: "emp@erp.test" },
      });

      await expect(
        service.update(
          "task-1",
          { dueDate: "2026-12-12T00:00:00.000Z" },
          subAdmin,
        ),
      ).resolves.toBeTruthy();
    });

    it("stores a scheduled date as that calendar day at UTC midnight", async () => {
      const existing = { ...task, assigneeId: "emp-1", dueDate: null };
      prisma.task.findUnique.mockResolvedValue(existing);
      prisma.task.update.mockResolvedValue({
        ...existing,
        dueDate: new Date("2026-12-10T00:00:00.000Z"),
      });

      await service.update("task-1", { dueDate: "2026-12-10T15:30:00" }, admin);

      expect(prisma.task.update.mock.calls[0][0].data.dueDate).toEqual(
        new Date("2026-12-10T00:00:00.000Z"),
      );
    });

    it("does not notify when the same day is resubmitted with a time", async () => {
      const existing = {
        ...task,
        taskIdentifier: "TASK-0001",
        assigneeId: "emp-1",
        dueDate: new Date("2026-12-10T00:00:00.000Z"),
      };
      prisma.task.findUnique.mockResolvedValue(existing);
      prisma.task.update.mockResolvedValue({ ...existing });

      await service.update("task-1", { dueDate: "2026-12-10T15:30:00" }, admin);

      expect(notificationService.createNotification).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: "TASK_DEADLINE_CHANGED" }),
      );
    });
  });

  describe("employee ownership", () => {
    const reassigned = { ...task, assigneeId: "emp-2", createdById: "emp-1" };

    it("cannot change a task assigned to someone else", async () => {
      prisma.task.findUnique.mockResolvedValue(reassigned);
      await expect(
        service.update("task-1", { status: "COMPLETED" as any }, employee),
      ).rejects.toThrow("your own tasks");
      expect(prisma.task.update).not.toHaveBeenCalled();
    });

    it("cannot delete a task they created but no longer hold", async () => {
      prisma.task.findUnique.mockResolvedValue(reassigned);
      await expect(service.remove("task-1", employee)).rejects.toThrow("cannot delete");
      expect(prisma.task.delete).not.toHaveBeenCalled();
    });
  });

  describe("blocked status", () => {
    it("can only be entered and left through the blocker actions", async () => {
      prisma.task.findUnique.mockResolvedValue({ ...task, status: "TODO" });
      await expect(
        service.update("task-1", { status: "BLOCKED" as any }, admin),
      ).rejects.toThrow("/block");
      prisma.task.findUnique.mockResolvedValue({ ...task, status: "BLOCKED" });
      await expect(
        service.update("task-1", { status: "TODO" as any }, admin),
      ).rejects.toThrow("Resolve the blocker");
    });
  });

  it("refuses to move a task into an inaccessible project", async () => {
    prisma.task.findUnique.mockResolvedValue({ ...task, assigneeId: "sub-1", projectId: "p1" });
    (prisma as any).project = {
      findUnique: jest.fn().mockResolvedValue({
        id: "p2", ownerId: "other", createdById: "other", members: [], status: "ACTIVE",
      }),
    };
    prisma.employeeProfile.findMany.mockResolvedValue([]);
    await expect(
      service.update("task-1", { projectId: "p2" }, subAdmin),
    ).rejects.toThrow("do not have access");
    delete (prisma as any).project;
  });

  it("lets a Sub-Admin open a task where their team holds a subtask", async () => {
    prisma.task.findUnique.mockResolvedValue({ ...task, assigneeId: "x", createdById: "y" });
    prisma.employeeProfile.findUnique.mockResolvedValue(null);
    prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);
    (prisma as any).subtask = { findFirst: jest.fn().mockResolvedValue({ id: "s1" }) };
    await expect(service.findOne("task-1", subAdmin)).resolves.toBeDefined();
    delete (prisma as any).subtask;
  });
});
