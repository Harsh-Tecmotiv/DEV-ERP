import { AuthService } from "../auth/auth.service";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import * as argon2 from "argon2";
import { Role } from "@erp/shared";

jest.mock("argon2", () => ({
  verify: jest.fn(),
  hash: jest.fn(),
}));

describe("AuthService", () => {
  let service: AuthService;
  let prisma: typeof mockPrismaService;

  const baseUser = {
    id: "user-1",
    email: "admin@erp.test",
    passwordHash: "hashed-password",
    role: Role.ADMIN,
    isActive: true,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(mockPrismaService as unknown as PrismaService);
    prisma = mockPrismaService;
  });

  describe("login", () => {
    it("should authenticate a valid user and create a session", async () => {
      const verifySpy = jest.spyOn(argon2, "verify").mockResolvedValue(true);
      const hashSpy = jest.spyOn(argon2, "hash").mockResolvedValue("hash");

      prisma.user.findUnique.mockResolvedValue(baseUser);
      prisma.session.deleteMany.mockResolvedValue({ count: 1 });
      prisma.session.create.mockResolvedValue({
        id: "sess-1",
        token: "token-abc",
        userId: "user-1",
        expiresAt: new Date(Date.now() + 86400000),
      });
      prisma.user.update.mockResolvedValue({});

      const result = await service.login("admin@erp.test", "secret123");

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: "admin@erp.test" },
      });
      expect(verifySpy).toHaveBeenCalledWith("hashed-password", "secret123");
      expect(prisma.session.create).toHaveBeenCalled();
      expect(typeof result.token).toBe("string");
      expect(result.token.length).toBeGreaterThan(0);
      expect(result.user.id).toBe("user-1");

      verifySpy.mockRestore();
      hashSpy.mockRestore();
    });

    it("should reject inactive users", async () => {
      prisma.user.findUnique.mockResolvedValue({ ...baseUser, isActive: false });

      await expect(
        service.login("admin@erp.test", "secret123"),
      ).rejects.toThrow("Invalid email or password");
    });

    it("should reject wrong password", async () => {
      jest.spyOn(argon2, "verify").mockResolvedValue(false);
      prisma.user.findUnique.mockResolvedValue(baseUser);

      await expect(
        service.login("admin@erp.test", "wrong"),
      ).rejects.toThrow("Invalid email or password");
    });

    it("should reject non-existent user", async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login("nope@erp.test", "secret123"),
      ).rejects.toThrow("Invalid email or password");
    });
  });

  describe("changePassword", () => {
    it("should change password and revoke sessions", async () => {
      jest.spyOn(argon2, "verify").mockResolvedValue(true);
      jest.spyOn(argon2, "hash").mockResolvedValue("new-hash");

      prisma.user.findUnique.mockResolvedValue(baseUser);
      prisma.user.update.mockResolvedValue({});
      prisma.session.deleteMany.mockResolvedValue({ count: 1 });

      await service.changePassword("user-1", "oldpass", "newpass123");

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: "user-1" },
        data: { passwordHash: "new-hash", mustChangePassword: false },
      });
      expect(prisma.session.deleteMany).toHaveBeenCalledWith({
        where: { userId: "user-1" },
      });
    });

    it("should reject wrong current password", async () => {
      jest.spyOn(argon2, "verify").mockResolvedValue(false);
      prisma.user.findUnique.mockResolvedValue(baseUser);

      await expect(
        service.changePassword("user-1", "wrong", "newpass123"),
      ).rejects.toThrow("Current password is incorrect");
    });
  });

  describe("inviteUser", () => {
    const adminUser = { ...baseUser, id: "admin-1", role: Role.ADMIN };

    it("should create an employee with a temp password", async () => {
      jest.spyOn(argon2, "hash").mockResolvedValue("temp-hash");

      prisma.user.findUnique
        .mockResolvedValueOnce(adminUser) // invitedBy check
        .mockResolvedValueOnce(null); // email conflict check

      prisma.user.create.mockResolvedValue({
        id: "emp-1",
        email: "emp@erp.test",
        role: Role.EMPLOYEE,
      });
      prisma.employeeProfile.create.mockResolvedValue({});

      const result = await service.inviteUser(
        { email: "emp@erp.test", role: Role.EMPLOYEE },
        "admin-1",
      );

      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ email: "emp@erp.test" }),
        }),
      );
      expect(prisma.employeeProfile.create).toHaveBeenCalled();
      expect(result.email).toBe("emp@erp.test");
    });

    it("should reject non-Admin inviters", async () => {
      const subAdmin = { ...baseUser, id: "sub-1", role: Role.SUB_ADMIN };
      prisma.user.findUnique.mockResolvedValue(subAdmin);

      await expect(
        service.inviteUser(
          { email: "x@erp.test", role: Role.EMPLOYEE },
          "sub-1",
        ),
      ).rejects.toThrow("Only Admins can invite users");
    });

    it("should reject duplicate email", async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(adminUser)
        .mockResolvedValueOnce({ id: "existing", email: "emp@erp.test" });

      await expect(
        service.inviteUser(
          { email: "emp@erp.test", role: Role.EMPLOYEE },
          "admin-1",
        ),
      ).rejects.toThrow("already exists");
    });
  });

  describe("forgotPassword", () => {
    it("answers the same for unknown and deactivated accounts", async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.forgotPassword("no@erp.test")).resolves.toBeUndefined();
      prisma.user.findUnique.mockResolvedValue({ ...baseUser, isActive: false });
      await expect(service.forgotPassword(baseUser.email)).resolves.toBeUndefined();
      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
    });
  });

  describe("email case", () => {
    it("matches emails regardless of case", async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.login(" Admin@ERP.test ", "x")).rejects.toThrow();
      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: "admin@erp.test" },
      });
    });
  });

  describe("issueTemporaryPassword", () => {
    it("forces a change and ends the user's sessions", async () => {
      jest.spyOn(argon2, "hash").mockResolvedValue("temp-hash");
      prisma.user.findUnique.mockResolvedValue(baseUser);
      prisma.user.update.mockResolvedValue({});
      prisma.session.deleteMany.mockResolvedValue({ count: 1 });
      prisma.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });
      prisma.$transaction.mockImplementation((ops: Promise<unknown>[]) => Promise.all(ops));

      const result = await service.issueTemporaryPassword("user-1", "admin-1");

      expect(result.temporaryPassword).toHaveLength(14);
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: "user-1" },
        data: { passwordHash: "temp-hash", mustChangePassword: true },
      });
      expect(prisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: "user-1" } });
    });

    it("refuses the Admin's own account", async () => {
      await expect(service.issueTemporaryPassword("admin-1", "admin-1")).rejects.toThrow("Settings");
    });
  });
});
