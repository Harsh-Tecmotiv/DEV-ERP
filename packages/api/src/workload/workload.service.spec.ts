import { ForbiddenException } from "@nestjs/common";
import { DifficultyGrade, Role, TaskStatus, WorkloadLevel } from "@erp/shared";
import { WorkloadService } from "./workload.service";

describe("WorkloadService", () => {
  let service: WorkloadService;
  let prisma: any;

  const admin = { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN };
  const subAdmin = { id: "sub-1", email: "sub@erp.test", role: Role.SUB_ADMIN };
  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE };

  beforeEach(() => {
    prisma = {
      systemSetting: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
      },
      employeeProfile: { findMany: jest.fn().mockResolvedValue([]) },
      user: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "emp-1",
            email: "emp@erp.test",
            role: Role.EMPLOYEE,
            employeeProfile: { department: "Engineering" },
          },
        ]),
      },
      task: { findMany: jest.fn().mockResolvedValue([]) },
      subtask: { findMany: jest.fn().mockResolvedValue([]) },
    };
    service = new WorkloadService(prisma);
  });

  it("forbids employees from assessing workload", async () => {
    await expect(
      service.assessAssignment("emp-1", employee, { difficultyGrade: DifficultyGrade.A }),
    ).rejects.toThrow(ForbiddenException);
  });

  it("forbids Sub-Admin from assessing employees outside their scope", async () => {
    prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);
    await expect(
      service.assessAssignment("outsider-1", subAdmin, { difficultyGrade: DifficultyGrade.B }),
    ).rejects.toThrow(ForbiddenException);
  });

  it("returns 0 score and NORMAL when employee has no active work", async () => {
    const res = await service.assessAssignment("emp-1", admin, {
      difficultyGrade: DifficultyGrade.C,
    });
    expect(res.totalScore).toBe(0);
    expect(res.level).toBe(WorkloadLevel.NORMAL);
    expect(res.projectedScore).toBe(3);
    expect(res.projectedLevel).toBe(WorkloadLevel.NORMAL);
    expect(res.warningRequired).toBe(false);
  });

  it("avoids double-counting parent task when active subtasks exist and triggers OVERLOADED warning", async () => {
    prisma.task.findMany.mockResolvedValue([
      {
        id: "t-1",
        assigneeId: "emp-1",
        projectId: "p-1",
        status: TaskStatus.IN_PROGRESS,
        difficultyGrade: DifficultyGrade.A, // 5 pts (should NOT be counted because subtasks exist)
        dueDate: null,
        subtasks: [{ id: "s-1" }, { id: "s-2" }],
      },
      {
        id: "t-2",
        assigneeId: "emp-1",
        projectId: "p-1",
        status: TaskStatus.BLOCKED,
        difficultyGrade: DifficultyGrade.A, // 5 pts blocked
        dueDate: null,
        subtasks: [],
      },
      {
        id: "t-3",
        assigneeId: "emp-1",
        projectId: "p-1",
        status: TaskStatus.TODO,
        difficultyGrade: DifficultyGrade.B, // 4 pts active
        dueDate: null,
        subtasks: [],
      },
    ]);
    prisma.subtask.findMany.mockResolvedValue([
      {
        id: "s-1",
        assigneeId: "emp-1",
        status: TaskStatus.IN_PROGRESS,
        difficultyGrade: DifficultyGrade.B, // 4 pts
        dueDate: null,
        task: { id: "t-1", projectId: "p-1", difficultyGrade: DifficultyGrade.A, subtasks: [{ id: "s-1" }, { id: "s-2" }] },
      },
    ]);

    // Total = 4 (t-3) + 5 (t-2 blocked) + 4 (s-1) = 13 (NOT 18!)
    const res = await service.assessAssignment("emp-1", admin, {
      difficultyGrade: DifficultyGrade.C, // +3 -> 16 (OVERLOADED > 12)
    });

    expect(res.actionableScore).toBe(8);
    expect(res.blockedScore).toBe(5);
    expect(res.totalScore).toBe(13);
    expect(res.projectedScore).toBe(16);
    expect(res.projectedLevel).toBe(WorkloadLevel.OVERLOADED);
    expect(res.overloadWarning).toBe(true);
  });
});
