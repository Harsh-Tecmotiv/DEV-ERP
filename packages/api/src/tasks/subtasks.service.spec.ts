import { ConflictException, ForbiddenException } from "@nestjs/common";
import { DifficultyGrade, Role, TaskStatus, WorkloadLevel } from "@erp/shared";
import { SubtasksService } from "./subtasks.service";

describe("SubtasksService", () => {
  let service: SubtasksService;
  let prisma: any;
  let notificationService: any;
  let workloadService: any;

  const admin = { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN, isActive: true };
  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE, isActive: true };

  beforeEach(() => {
    prisma = {
      task: {
        findUnique: jest.fn().mockResolvedValue({
          id: "task-1",
          title: "Parent Task",
          assigneeId: "emp-1",
          createdById: "admin-1",
          assignee: { id: "emp-1", employeeProfile: null },
        }),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: "emp-1",
          email: "emp@erp.test",
          isActive: true,
        }),
      },
      subtask: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      subtaskActivity: { create: jest.fn().mockResolvedValue({}) },
      taskActivity: { create: jest.fn().mockResolvedValue({}) },
    };
    notificationService = {
      createNotification: jest.fn().mockResolvedValue({}),
      notifyUsers: jest.fn().mockResolvedValue([]),
      getManagerIdsForEmployee: jest.fn().mockResolvedValue([]),
      getAdminIds: jest.fn().mockResolvedValue(["admin-1"]),
    };
    workloadService = {
      assessAssignment: jest.fn().mockResolvedValue({
        projectedLevel: WorkloadLevel.NORMAL,
        totalScore: 2,
        projectedScore: 5,
      }),
    };
    service = new SubtasksService(prisma, notificationService, workloadService);
  });

  it("strips difficultyGrade and workloadOverride fields from Employee subtask queries", async () => {
    prisma.subtask.findMany.mockResolvedValue([
      {
        id: "sub-1",
        subtaskIdentifier: "SUB-0001",
        title: "Build form",
        status: TaskStatus.TODO,
        difficultyGrade: DifficultyGrade.A,
        workloadOverrideAcknowledged: true,
        workloadOverrideReason: "Urgent",
        assigneeId: "emp-1",
      },
    ]);

    const res = await service.findByTask("task-1", employee);
    expect(res[0]).not.toHaveProperty("difficultyGrade");
    expect(res[0]).not.toHaveProperty("workloadOverrideAcknowledged");
    expect(res[0]).not.toHaveProperty("workloadOverrideReason");
  });

  it("blocks overloaded subtask assignment unless acknowledgeWorkloadWarning is true", async () => {
    workloadService.assessAssignment.mockResolvedValue({
      projectedLevel: WorkloadLevel.OVERLOADED,
      warningMessage: "Overloaded!",
    });

    await expect(
      service.create(
        "task-1",
        {
          title: "Heavy subtask",
          assigneeId: "emp-1",
          difficultyGrade: DifficultyGrade.A,
        },
        admin,
      ),
    ).rejects.toThrow(ConflictException);
  });

  it("counts an ungraded subtask as its share of the task grade", async () => {
    prisma.task.findUnique.mockResolvedValue({
      id: "task-1",
      assigneeId: "emp-1",
      createdById: "admin-1",
      difficultyGrade: DifficultyGrade.A,
    });
    prisma.subtask.count = jest.fn().mockResolvedValue(1);
    workloadService.assessAssignment.mockResolvedValue({
      projectedLevel: WorkloadLevel.OVERLOADED,
    });

    await expect(
      service.create("task-1", { title: "Ungraded", assigneeId: "emp-1" }, admin),
    ).rejects.toThrow(ConflictException);

    expect(workloadService.assessAssignment).toHaveBeenCalledWith(
      "emp-1",
      admin,
      expect.objectContaining({ difficultyGrade: DifficultyGrade.A, weightShare: 2 }),
    );
  });

  it("forbids employees from editing subtask title or difficultyGrade", async () => {
    prisma.subtask.findUnique.mockResolvedValue({
      id: "sub-1",
      taskId: "task-1",
      assigneeId: "emp-1",
      status: TaskStatus.TODO,
    });

    await expect(
      service.update(
        "sub-1",
        { title: "Hacked", difficultyGrade: DifficultyGrade.E },
        employee,
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
