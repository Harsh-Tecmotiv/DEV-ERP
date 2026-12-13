import { Test } from "@nestjs/testing";
import { TasksService } from "./tasks.service";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { Role, TaskStatus, TaskPriority } from "@erp/shared";

describe("TasksService (extended)", () => {
  let service: TasksService;
  let prisma: typeof mockPrismaService;

  const admin = { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN, isActive: true };
  const subAdmin = { id: "sub-1", email: "sub@erp.test", role: Role.SUB_ADMIN, isActive: true };
  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE, isActive: true };

  const taskWithFields = {
    id: "task-1",
    taskIdentifier: "TASK-0001",
    title: "Implement login",
    description: "Implement OAuth login",
    status: TaskStatus.TODO,
    priority: TaskPriority.HIGH,
    startDate: new Date(),
    dueDate: new Date(Date.now() + 86400000),
    completedAt: null,
    estimatedEffort: 8,
    assigneeId: "emp-1",
    createdById: "admin-1",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TasksService(
      mockPrismaService as unknown as PrismaService,
      {
        createNotification: jest.fn().mockResolvedValue({}),
        notifyUsers: jest.fn().mockResolvedValue(0),
        getManagerIdsForEmployee: jest.fn().mockResolvedValue([]),
      } as any,
    );
    prisma = mockPrismaService;
  });

  describe("create with extended fields", () => {
    it("should create a task with taskIdentifier, startDate, estimatedEffort", async () => {
      const assignee = {
        id: "emp-1",
        email: "emp@erp.test",
        role: Role.EMPLOYEE,
        isActive: true,
        employeeProfile: { subAdminId: "sub-1", reportingManagerId: "admin-1" },
      };
      prisma.user.findUnique.mockResolvedValue(assignee);
      prisma.task.create.mockImplementation((args: any) => args.data);
      prisma.taskActivity.create.mockResolvedValue({});

      const result = await service.createExtended(
        {
          projectId: "proj-1",
          title: "Implement login",
          description: "Implement OAuth login",
          priority: TaskPriority.HIGH,
          startDate: new Date().toISOString(),
          dueDate: new Date(Date.now() + 86400000).toISOString(),
          estimatedEffort: 8,
          assigneeId: "emp-1",
        },
        admin,
      );

      expect(prisma.task.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taskIdentifier: expect.stringMatching(/^TASK-\d{4}$/),
            title: "Implement login",
            estimatedEffort: 8,
            assigneeId: "emp-1",
            createdById: "admin-1",
          }),
        }),
      );
      expect(result.taskIdentifier).toMatch(/^TASK-\d{4}$/);
    });

    it("should generate unique task identifier", async () => {
      const assignee = {
        id: "emp-1",
        email: "emp@erp.test",
        role: Role.EMPLOYEE,
        isActive: true,
        employeeProfile: { subAdminId: "sub-1", reportingManagerId: "admin-1" },
      };
      prisma.user.findUnique.mockResolvedValue(assignee);
      prisma.task.create.mockImplementation((args: any) => args.data);
      prisma.taskActivity.create.mockResolvedValue({});

      const result1 = await service.createExtended(
        { projectId: "proj-1", title: "Task 1", assigneeId: "emp-1" },
        admin,
      );
      const result2 = await service.createExtended(
        { projectId: "proj-1", title: "Task 2", assigneeId: "emp-1" },
        admin,
      );

      expect(result1.taskIdentifier).not.toBe(result2.taskIdentifier);
      expect(result1.taskIdentifier).toMatch(/^TASK-\d{4}$/);
      expect(result2.taskIdentifier).toMatch(/^TASK-\d{4}$/);
    });

    it("Admin can assign task to any employee", async () => {
      const anyEmployee = {
        id: "emp-2",
        email: "emp2@erp.test",
        role: Role.EMPLOYEE,
        isActive: true,
        employeeProfile: { subAdminId: "sub-2", reportingManagerId: "admin-1" },
      };
      prisma.user.findUnique.mockResolvedValue(anyEmployee);
      prisma.task.create.mockImplementation((args: any) => args.data);
      prisma.taskActivity.create.mockResolvedValue({});

      await service.createExtended(
        { projectId: "proj-1", title: "Task", assigneeId: "emp-2" },
        admin,
      );

      expect(prisma.task.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ assigneeId: "emp-2" }),
        }),
      );
    });

    it("Sub-Admin can only assign to team members", async () => {
      const outsider = {
        id: "emp-99",
        email: "outsider@erp.test",
        role: Role.EMPLOYEE,
        isActive: true,
        employeeProfile: { subAdminId: "sub-99", reportingManagerId: "admin-1" },
      };
      prisma.user.findUnique.mockResolvedValue(outsider);

      await expect(
        service.createExtended(
          { projectId: "proj-1", title: "Task", assigneeId: "emp-99" },
          subAdmin,
        ),
      ).rejects.toThrow("not in your team");
    });

    it("Employee cannot create task for another employee", async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: "emp-2",
        email: "emp2@erp.test",
        role: Role.EMPLOYEE,
        isActive: true,
      });

      await expect(
        service.createExtended(
          { projectId: "proj-1", title: "Task", assigneeId: "emp-2" },
          employee,
        ),
      ).rejects.toThrow("only create tasks for themselves");
    });
  });

  describe("status change with activity", () => {
    it("should record activity when status changes", async () => {
      const ownTask = { ...taskWithFields, assigneeId: "emp-1" };
      prisma.task.findUnique.mockResolvedValue(ownTask);
      prisma.task.update.mockResolvedValue({ ...ownTask, status: TaskStatus.IN_PROGRESS });
      prisma.taskActivity.create.mockResolvedValue({});

      await service.updateStatus("task-1", TaskStatus.IN_PROGRESS, employee);

      expect(prisma.taskActivity.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            taskId: "task-1",
            action: "STATUS_CHANGED",
            actorId: "emp-1",
          }),
        }),
      );
    });

    it("should set completedAt when status becomes COMPLETED", async () => {
      const ownTask = { ...taskWithFields, assigneeId: "emp-1", status: TaskStatus.IN_PROGRESS };
      prisma.task.findUnique.mockResolvedValue(ownTask);
      prisma.task.update.mockResolvedValue({ ...ownTask, status: TaskStatus.COMPLETED, completedAt: new Date() });
      prisma.taskActivity.create.mockResolvedValue({});

      await service.updateStatus("task-1", TaskStatus.COMPLETED, employee);

      expect(prisma.task.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "task-1" },
          data: expect.objectContaining({
            status: TaskStatus.COMPLETED,
            completedAt: expect.any(Date),
          }),
        }),
      );
    });

    it("should clear completedAt when status moves away from COMPLETED", async () => {
      const completedTask = { ...taskWithFields, assigneeId: "emp-1", status: TaskStatus.COMPLETED, completedAt: new Date() };
      prisma.task.findUnique.mockResolvedValue(completedTask);
      prisma.task.update.mockResolvedValue({ ...completedTask, status: TaskStatus.IN_PROGRESS, completedAt: null });
      prisma.taskActivity.create.mockResolvedValue({});

      await service.updateStatus("task-1", TaskStatus.IN_PROGRESS, employee);

      expect(prisma.task.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            completedAt: null,
          }),
        }),
      );
    });
  });
});
