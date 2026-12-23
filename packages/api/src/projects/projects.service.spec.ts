import { ForbiddenException } from "@nestjs/common";
import { ProjectStatus, Role, TaskPriority } from "@erp/shared";
import { ProjectsService } from "./projects.service";

describe("ProjectsService", () => {
  let service: ProjectsService;
  let prisma: any;
  let notificationService: any;

  const admin = { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN, isActive: true };
  const subAdmin = { id: "sub-1", email: "sub@erp.test", role: Role.SUB_ADMIN, isActive: true };
  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE, isActive: true };

  beforeEach(() => {
    prisma = {
      project: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      projectMember: {
        findMany: jest.fn(),
        createMany: jest.fn(),
        deleteMany: jest.fn(),
        upsert: jest.fn(),
      },
      employeeProfile: {
        findMany: jest.fn(),
      },
      user: {
        findMany: jest.fn(),
      },
      task: {
        findFirst: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
      $transaction: jest.fn((ops: any[]) => Promise.all(ops)),
    };
    prisma.project.delete = jest.fn().mockResolvedValue({});
    notificationService = {
      notifyUsers: jest.fn().mockResolvedValue([]),
    };
    service = new ProjectsService(prisma, notificationService);
  });

  it("forbids employees from creating projects", async () => {
    await expect(
      service.create({ name: "Secret Project" }, employee),
    ).rejects.toThrow(ForbiddenException);
  });

  it("allows Admin to create a project and notifies added members", async () => {
    prisma.project.findFirst.mockResolvedValue(null);
    prisma.user.findMany.mockResolvedValue([
      { id: "admin-1", role: Role.ADMIN },
    ]);
    prisma.project.create.mockResolvedValue({
      id: "proj-1",
      projectIdentifier: "PRJ-0001",
      name: "ERP Core",
      status: ProjectStatus.ACTIVE,
      priority: TaskPriority.HIGH,
      ownerId: "admin-1",
      createdById: "admin-1",
    });

    const created = await service.create(
      { name: "ERP Core", priority: TaskPriority.HIGH },
      admin,
    );

    expect(created.projectIdentifier).toBe("PRJ-0001");
    expect(prisma.project.create).toHaveBeenCalled();
  });

  it("prevents Sub-Admin from adding employees outside their team", async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: "sub-1", role: Role.SUB_ADMIN },
    ]);
    prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);

    await expect(
      service.create({ name: "Team Project", memberIds: ["outsider-1"] }, subAdmin),
    ).rejects.toThrow(ForbiddenException);
  });

  it("strips difficultyGrade from project tasks when viewed by an Employee", async () => {
    prisma.project.findUnique
      .mockResolvedValueOnce({
        id: "proj-1",
        ownerId: "admin-1",
        createdById: "admin-1",
        members: [{ userId: "emp-1" }],
      })
      .mockResolvedValueOnce({
        id: "proj-1",
        projectIdentifier: "PRJ-0001",
        name: "ERP Core",
        ownerId: "admin-1",
        createdById: "admin-1",
        members: [],
        tasks: [{ id: "t-1", status: "TODO", subtasks: [] }],
      });

    await service.findOne("proj-1", employee);

    expect(prisma.project.findUnique).toHaveBeenLastCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          tasks: expect.objectContaining({
            select: expect.objectContaining({
              difficultyGrade: false,
            }),
          }),
        }),
      }),
    );
  });

  it("allows Admin to delete an empty project and blocks deleting one with tasks", async () => {
    prisma.project.findUnique.mockResolvedValue({
      id: "proj-1",
      ownerId: "admin-1",
      createdById: "admin-1",
      members: [],
    });
    prisma.task.count.mockResolvedValueOnce(2).mockResolvedValueOnce(0);

    await expect(service.remove("proj-1", admin)).rejects.toThrow(
      "Cannot delete a project that has tasks",
    );

    const res = await service.remove("proj-1", admin);
    expect(res).toEqual({ deleted: true });
  });

  it("limits a Sub-Admin to their team's tasks in someone else's project", async () => {
    prisma.project.findUnique.mockResolvedValue({
      id: "p1", ownerId: "admin-1", createdById: "admin-1",
      members: [{ userId: "sub-9" }], tasks: [],
    });
    prisma.employeeProfile.findMany.mockResolvedValue([]);
    await service.findOne("p1", { id: "sub-9", role: "SUB_ADMIN" } as any);
    const calls = prisma.project.findUnique.mock.calls;
    expect(JSON.stringify(calls[calls.length - 1][0])).toContain('"in":["sub-9"]');
  });
});
