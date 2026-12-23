import { Test } from "@nestjs/testing";
import { NotificationService } from "./notification.service";
import { EmailService } from "./email.service";
import { NotificationEventsService } from "./notification-events.service";
import { PushService } from "./push.service";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";

describe("NotificationService", () => {
  let service: NotificationService;
  let prisma: typeof mockPrismaService;
  let emailService: EmailService;
  let events: NotificationEventsService;
  let pushService: PushService;

  beforeEach(() => {
    jest.clearAllMocks();
    emailService = {
      sendNotification: jest.fn().mockResolvedValue(undefined),
    } as unknown as EmailService;
    events = {
      publish: jest.fn(),
      publishUnread: jest.fn(),
      subscribe: jest.fn(),
    } as unknown as NotificationEventsService;
    pushService = {
      sendToUser: jest.fn().mockResolvedValue({ sent: 1, removed: 0 }),
    } as unknown as PushService;
    service = new NotificationService(
      mockPrismaService as unknown as PrismaService,
      emailService,
      events,
      pushService,
    );
    prisma = mockPrismaService;
  });

  describe("createNotification", () => {
    it("sends no email once an Admin has switched email off", async () => {
      prisma.systemSetting.findMany.mockResolvedValueOnce([
        { key: "notifications.emailEnabled", value: false },
      ]);
      prisma.notification.create.mockResolvedValue({
        id: "notif-2",
        title: "T",
        content: "C",
        user: { email: "emp@erp.test" },
      });

      await service.createNotification({ userId: "user-1", type: "X", title: "T", content: "C" });

      expect(emailService.sendNotification).not.toHaveBeenCalled();
      expect(pushService.sendToUser).toHaveBeenCalled();
    });

    it("should create a notification", async () => {
      prisma.notification.create.mockResolvedValue({
        id: "notif-1",
        userId: "user-1",
        type: "TASK_BLOCKED",
        title: "Task Blocked",
        content: "Task TASK-0001 has been blocked",
        read: false,
        createdAt: new Date(),
      });

      const result = await service.createNotification({
        userId: "user-1",
        type: "TASK_BLOCKED",
        title: "Task Blocked",
        content: "Task TASK-0001 has been blocked",
      });

      expect(prisma.notification.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: "user-1",
            type: "TASK_BLOCKED",
            title: "Task Blocked",
            content: "Task TASK-0001 has been blocked",
            read: false,
          }),
        }),
      );
      expect(result.id).toBe("notif-1");
      expect(events.publish).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({ type: "notification" }),
      );
      expect(pushService.sendToUser).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({ title: "Task Blocked" }),
      );
    });

    it("should suppress a duplicate dedupeKey", async () => {
      prisma.notification.create.mockRejectedValue(
        Object.assign(new Error("Unique constraint failed"), { code: "P2002" }),
      );

      const result = await service.createNotification({
        userId: "user-1",
        type: "TASK_DUE",
        title: "Task due soon",
        content: "TASK-0001 is due tomorrow",
        dedupeKey: "TASK_DUE:task-1:2026-12-10",
      });

      expect(result).toBeNull();
      expect(events.publish).not.toHaveBeenCalled();
      expect(pushService.sendToUser).not.toHaveBeenCalled();
    });

    it("should suppress push and email when the user disabled them", async () => {
      prisma.notification.create.mockResolvedValue({
        id: "n1",
        userId: "user-1",
        type: "TASK_ASSIGNED",
        category: "TASK",
        title: "New task",
        content: "Do it",
        link: null,
        dedupeKey: null,
        read: false,
        createdAt: new Date(),
        user: {
          id: "user-1",
          email: "u@erp.test",
          role: "EMPLOYEE",
          notificationPreferences: { email: false, push: false, inApp: true },
        },
      });

      await service.createNotification({
        userId: "user-1",
        type: "TASK_ASSIGNED",
        title: "New task",
        content: "Do it",
      });

      expect(pushService.sendToUser).not.toHaveBeenCalled();
      expect(emailService.sendNotification).not.toHaveBeenCalled();
      expect(events.publish).toHaveBeenCalled();
    });

    it("should deliver by default when preferences are unset", async () => {
      prisma.notification.create.mockResolvedValue({
        id: "n1",
        userId: "user-1",
        type: "TASK_ASSIGNED",
        category: "TASK",
        title: "New task",
        content: "Do it",
        link: null,
        dedupeKey: null,
        read: false,
        createdAt: new Date(),
        user: {
          id: "user-1",
          email: "u@erp.test",
          role: "EMPLOYEE",
          notificationPreferences: null,
        },
      });

      await service.createNotification({
        userId: "user-1",
        type: "TASK_ASSIGNED",
        title: "New task",
        content: "Do it",
      });

      expect(pushService.sendToUser).toHaveBeenCalled();
      expect(emailService.sendNotification).toHaveBeenCalled();
    });

    it("should mark all notifications read and publish the new unread count", async () => {
      prisma.notification.updateMany.mockResolvedValue({ count: 2 });
      prisma.notification.count.mockResolvedValue(0);

      const result = await service.markAllAsRead("user-1");

      expect(prisma.notification.updateMany).toHaveBeenCalledWith({
        where: { userId: "user-1", read: false },
        data: { read: true },
      });
      expect(events.publishUnread).toHaveBeenCalledWith("user-1", 0);
      expect(result.count).toBe(2);
    });
  });

  describe("getNotifications", () => {
    it("should return notifications for a user", async () => {
      const notifications = [
        { id: "n1", userId: "user-1", type: "TASK_BLOCKED", title: "Blocked", content: "Task blocked", read: false, createdAt: new Date() },
      ];
      prisma.notification.findMany.mockResolvedValue(notifications);
      prisma.notification.count.mockResolvedValue(1);

      const result = await service.getNotifications("user-1", { page: 1, limit: 20 });

      expect(prisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: "user-1" },
          orderBy: { createdAt: "desc" },
        }),
      );
      expect(result.notifications.length).toBe(1);
    });

    it("should mark notification as read", async () => {
      prisma.notification.findUnique.mockResolvedValue({
        id: "n1", userId: "user-1", read: false,
      });
      prisma.notification.update.mockResolvedValue({
        id: "n1", userId: "user-1", read: true,
      });

      const result = await service.markAsRead("n1", "user-1");

      expect(prisma.notification.update).toHaveBeenCalledWith({
        where: { id: "n1" },
        data: { read: true },
      });
      expect(result.read).toBe(true);
    });

    it("should reject marking another user's notification as read", async () => {
      prisma.notification.findUnique.mockResolvedValue({
        id: "n1", userId: "other-user", read: false,
      });

      await expect(service.markAsRead("n1", "user-1")).rejects.toThrow(
        "cannot mark this notification as read",
      );
    });

    it("should filter notifications by category", async () => {
      prisma.notification.findMany.mockResolvedValue([]);
      prisma.notification.count.mockResolvedValue(0);

      await service.getNotifications("user-1", { category: "TASK" });

      expect(prisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: "user-1", category: "TASK" },
        }),
      );
    });

    it("should return unread count", async () => {
      prisma.notification.count.mockResolvedValue(3);

      const result = await service.getUnreadCount("user-1");

      expect(prisma.notification.count).toHaveBeenCalledWith({
        where: { userId: "user-1", read: false },
      });
      expect(result.count).toBe(3);
    });
  });
});
