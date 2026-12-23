import { UsersService } from "../users/users.service";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "../notifications/notification.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { Role } from "@erp/shared";

describe("UsersService", () => {
  let service: UsersService;
  let prisma: typeof mockPrismaService;
  let notificationService: NotificationService;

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
    employeeProfile: {
      subAdminId: "sub-1",
      reportingManagerId: "sub-1",
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    notificationService = {
      notifyUsers: jest.fn().mockResolvedValue(0),
    } as unknown as NotificationService;
    service = new UsersService(
      mockPrismaService as unknown as PrismaService,
      notificationService,
    );
    prisma = mockPrismaService;
  });

  describe("findAll - organizational scope", () => {
    it("Admin can see all users", async () => {
      prisma.user.findMany.mockResolvedValue([admin, subAdmin, employee]);
      prisma.user.count.mockResolvedValue(3);

      const result = await service.findAll(admin, {});

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
      expect(result.users.length).toBe(3);
    });

    it("Sub-Admin can only see their team members", async () => {
      prisma.user.findMany.mockResolvedValue([subAdmin, employee]);
      prisma.user.count.mockResolvedValue(2);

      const result = await service.findAll(subAdmin, {});

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              expect.objectContaining({ id: "sub-1" }),
            ]),
          }),
        }),
      );
      expect(result.users.length).toBe(2);
    });

    it("Employee can only see themselves", async () => {
      prisma.user.findMany.mockResolvedValue([employee]);
      prisma.user.count.mockResolvedValue(1);

      const result = await service.findAll(employee, {});

      expect(result.users.length).toBe(1);
      expect(result.users[0].id).toBe("emp-1");
    });

    it("Sub-Admin search preserves team scope via AND", async () => {
      prisma.user.findMany.mockResolvedValue([employee]);
      prisma.user.count.mockResolvedValue(1);

      await service.findAll(subAdmin, { search: "emp" });

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([
              expect.objectContaining({ OR: expect.any(Array) }),
            ]),
          }),
        }),
      );
    });
  });

  describe("findOne - access control", () => {
    it("allows Admin to view any user", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);
      const result = await service.findOne("emp-1", admin);
      expect(result.id).toBe("emp-1");
    });

    it("allows a user to view themselves", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);
      const result = await service.findOne("emp-1", employee);
      expect(result.id).toBe("emp-1");
    });

    it("allows Sub-Admin to view their team member", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);
      const result = await service.findOne("emp-1", subAdmin);
      expect(result.id).toBe("emp-1");
    });

    it("rejects Sub-Admin viewing another Sub-Admin's employee", async () => {
      const otherEmployee = {
        ...employee,
        id: "emp-2",
        employeeProfile: {
          ...employee.employeeProfile,
          subAdminId: "sub-2",
          reportingManagerId: "sub-2",
        },
      };
      prisma.user.findUnique.mockResolvedValue(otherEmployee);

      await expect(service.findOne("emp-2", subAdmin)).rejects.toThrow(
        "You cannot access this user's information",
      );
    });

    it("rejects Employee viewing another employee", async () => {
      prisma.user.findUnique.mockResolvedValue(subAdmin);
      await expect(service.findOne("sub-1", employee)).rejects.toThrow(
        "You cannot access this user's information",
      );
    });
  });

  describe("updateUser - manager reassignment", () => {
    it("reassigns reporting manager in a transaction, preserving history", async () => {
      const target = {
        ...employee,
        employeeProfile: {
          ...employee.employeeProfile,
          subAdminId: "sub-1",
          reportingManagerId: "sub-1",
        },
      };

      prisma.user.findUnique.mockImplementation(async ({ where }: any) =>
        where.id === "admin-1" ? admin : target,
      );
      prisma.user.update.mockResolvedValue(target);
      prisma.employeeProfile.update.mockResolvedValue({});
      prisma.$transaction.mockImplementation(async (input: any) => {
        if (Array.isArray(input)) {
          const results = [];
          for (const op of input) results.push(await op);
          return results;
        }
        // Callback style: invoke with a mock tx client
        const tx = {
          user: prisma.user,
          employeeProfile: prisma.employeeProfile,
        };
        return input(tx);
      });

      await service.updateUser(
        "emp-1",
        { reportingManagerId: "admin-1", subAdminId: null },
        admin,
      );

      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it("prevents non-Admin from changing roles", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);

      await expect(
        service.updateUser("emp-1", { role: Role.ADMIN }, subAdmin),
      ).rejects.toThrow("Only Admins can change roles");
    });

    it("prevents promoting to Admin", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);

      await expect(
        service.updateUser("emp-1", { role: Role.ADMIN }, admin),
      ).rejects.toThrow("Cannot promote a user to Admin");
    });
  });

  describe("deactivateUser", () => {
    it("only Admin can deactivate", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);

      await expect(
        service.deactivateUser("emp-1", subAdmin),
      ).rejects.toThrow("Only Admins can deactivate accounts");
    });

    it("deactivates and revokes sessions", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);
      prisma.session.deleteMany.mockResolvedValue({ count: 1 });
      prisma.user.update.mockResolvedValue({ ...employee, isActive: false });

      const result = await service.deactivateUser("emp-1", admin);

      expect(prisma.session.deleteMany).toHaveBeenCalledWith({
        where: { userId: "emp-1" },
      });
      expect(result.isActive).toBe(false);
    });
  });

  describe("updateUser - account protection", () => {
    it("stops a Sub-Admin changing a team member's email or status", async () => {
      prisma.user.findUnique.mockResolvedValue(employee);
      await expect(
        service.updateUser("emp-1", { email: "mine@x.com" }, subAdmin),
      ).rejects.toThrow("Only Admins");
      await expect(
        service.updateUser("emp-1", { isActive: false }, subAdmin),
      ).rejects.toThrow("Only Admins");
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it("stops an Admin deactivating themselves", async () => {
      prisma.user.findUnique.mockResolvedValue(admin);
      await expect(
        service.updateUser("admin-1", { isActive: false }, admin),
      ).rejects.toThrow("your own account");
    });
  });

  describe("updateUser - manager assignment", () => {
    it("rejects an employee as manager", async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(employee)
        .mockResolvedValueOnce({ id: "emp-2", role: Role.EMPLOYEE, isActive: true });
      await expect(
        service.updateUser("emp-1", { reportingManagerId: "emp-2" }, admin),
      ).rejects.toThrow("active manager");
    });
  });
});
