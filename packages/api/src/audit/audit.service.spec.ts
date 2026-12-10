import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { AuditService, sanitizeAuditPayload } from "./audit.service";

describe("AuditService", () => {
  let service: AuditService;
  let prisma: typeof mockPrismaService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = mockPrismaService;
    prisma.auditLog.findMany.mockResolvedValue([]);
    prisma.auditLog.count.mockResolvedValue(0);
    prisma.auditLog.create.mockResolvedValue({ id: "a1" });
    service = new AuditService(mockPrismaService as unknown as PrismaService);
  });

  it("strips passwords, tokens, and push keys recursively", () => {
    const sanitized = sanitizeAuditPayload({
      email: "e@x.test",
      password: "secret",
      nested: { token: "t", keep: 1 },
      keys: { p256dh: "p", auth: "a" },
    });

    expect(sanitized).toEqual({
      email: "e@x.test",
      nested: { keep: 1 },
      keys: {},
    });
  });

  it("records an audit row", async () => {
    await service.record({
      actorId: "admin-1",
      action: "PATCH /users/:id",
      entityType: "User",
      entityId: "u1",
      before: { role: "EMPLOYEE" },
      after: { role: "SUB_ADMIN" },
    });

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: "admin-1",
        action: "PATCH /users/:id",
        entityType: "User",
        entityId: "u1",
        before: { role: "EMPLOYEE" },
        after: { role: "SUB_ADMIN" },
      }),
    });
  });

  it("never throws when the write fails", async () => {
    prisma.auditLog.create.mockRejectedValue(new Error("db down"));

    await expect(
      service.record({ action: "POST /x", entityType: "System" }),
    ).resolves.toBeUndefined();
  });

  it("filters and paginates the log", async () => {
    await service.findAll({
      actorId: "admin-1",
      entityType: "Task",
      action: "update",
      startDate: "2026-12-01",
      endDate: "2026-12-10",
      page: 2,
      limit: 10,
    });

    const call = prisma.auditLog.findMany.mock.calls[0][0];
    expect(call.where).toEqual(
      expect.objectContaining({
        actorId: "admin-1",
        entityType: "Task",
        action: { contains: "update", mode: "insensitive" },
        createdAt: {
          gte: new Date("2026-12-01"),
          lte: new Date("2026-12-10"),
        },
      }),
    );
    expect(call.skip).toBe(10);
    expect(call.take).toBe(10);
  });
});
