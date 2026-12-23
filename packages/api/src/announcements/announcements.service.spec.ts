import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Role } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "../notifications/notification.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { AnnouncementsService } from "./announcements.service";

describe("AnnouncementsService", () => {
  let service: AnnouncementsService;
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
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = mockPrismaService;
    prisma.announcement.create.mockResolvedValue({
      id: "a1",
      title: "Office closed",
      description: "Closed tomorrow",
      audience: "ALL",
      priority: "NORMAL",
      publishAt: new Date(0),
      expiresAt: null,
      createdById: "admin-1",
    });
    prisma.announcement.findMany.mockResolvedValue([]);
    prisma.announcement.findUnique.mockResolvedValue(null);
    prisma.user.findMany.mockResolvedValue([]);
    prisma.employeeProfile.findMany.mockResolvedValue([]);
    notificationService = {
      createNotification: jest.fn().mockResolvedValue({}),
    } as unknown as NotificationService;
    service = new AnnouncementsService(
      mockPrismaService as unknown as PrismaService,
      notificationService,
    );
  });

  it("notifies every active employee for an Admin announcement", async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: "emp-1" },
      { id: "emp-2" },
    ]);

    await service.create(
      {
        title: "Office closed",
        description: "Closed tomorrow",
        audience: "EMPLOYEES",
      },
      admin,
    );

    expect(notificationService.createNotification).toHaveBeenCalledTimes(2);
    expect(notificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "emp-1",
        category: "ANNOUNCEMENT",
        link: "/announcements",
        dedupeKey: "ANNOUNCEMENT:a1:emp-1",
      }),
    );
    expect(notificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "emp-2", dedupeKey: "ANNOUNCEMENT:a1:emp-2" }),
    );
  });

  it("forces a Sub-Admin announcement to their team only", async () => {
    prisma.employeeProfile.findMany.mockResolvedValue([
      { userId: "emp-1" },
    ]);
    prisma.announcement.create.mockResolvedValue({
      id: "a2",
      title: "Team sync",
      description: "Tomorrow",
      audience: "TEAM",
      priority: "NORMAL",
      publishAt: new Date(0),
      expiresAt: null,
      createdById: "sub-1",
    });

    await service.create(
      { title: "Team sync", description: "Tomorrow", audience: "ALL" },
      subAdmin,
    );

    expect(prisma.announcement.create.mock.calls[0][0].data.audience).toBe(
      "TEAM",
    );
    expect(notificationService.createNotification).toHaveBeenCalledTimes(1);
    expect(notificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "emp-1" }),
    );
  });

  it("lists only published, non-expired announcements an employee can see", async () => {
    await service.findAll(employee);

    const where = prisma.announcement.findMany.mock.calls[0][0].where;
    expect(where.publishAt).toEqual({ lte: expect.any(Date) });
    expect(where.AND).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          OR: expect.arrayContaining([
            { audience: "ALL" },
            { audience: "EMPLOYEES" },
          ]),
        }),
      ]),
    );
  });

  it("rejects an update by a non-author who is not an Admin", async () => {
    prisma.announcement.findUnique.mockResolvedValue({
      id: "a1",
      createdById: "sub-1",
    });

    await expect(
      service.update("a1", { title: "Changed" }, employee),
    ).rejects.toThrow(ForbiddenException);
  });

  it("throws when the announcement does not exist", async () => {
    prisma.announcement.findUnique.mockResolvedValue(null);

    await expect(
      service.update("missing", { title: "Changed" }, admin),
    ).rejects.toThrow(NotFoundException);
  });

  it("shows an employee their own Sub-Admin's team posts", async () => {
    prisma.employeeProfile.findUnique.mockResolvedValue({ subAdminId: "sub-1" });
    await service.findAll(employee);
    expect(JSON.stringify(prisma.announcement.findMany.mock.calls[0][0])).toContain(
      '{"audience":"TEAM","createdById":"sub-1"}',
    );
  });

  it("notifies a scheduled announcement once it is due", async () => {
    prisma.announcement.findMany.mockResolvedValue([
      { id: "a2", title: "t", description: "d", audience: "ALL", createdById: "admin-1" },
    ]);
    prisma.user.findMany.mockResolvedValue([{ id: "emp-1" }]);
    await service.notifyDueAnnouncements();
    expect(notificationService.createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ dedupeKey: "ANNOUNCEMENT:a2:emp-1" }),
    );
  });
});
