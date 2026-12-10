jest.mock("web-push", () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
  generateVAPIDKeys: jest.fn(),
}));

import * as webpush from "web-push";
import { PushService } from "./push.service";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";

describe("PushService", () => {
  let service: PushService;
  let prisma: typeof mockPrismaService;

  const subscription = {
    id: "sub-row-1",
    userId: "user-1",
    endpoint: "https://push.example/abc",
    p256dh: "p256dh-key",
    auth: "auth-secret",
    userAgent: "jest",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const dto = {
    endpoint: "https://push.example/abc",
    keys: { p256dh: "p256dh-key", auth: "auth-secret" },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = mockPrismaService;
    service = new PushService(mockPrismaService as unknown as PrismaService);
    // VAPID keys are not loaded in unit tests; enable delivery for these tests.
    (service as any).configured = true;
  });

  describe("subscribe", () => {
    it("upserts by endpoint so a device is never duplicated", async () => {
      prisma.pushSubscription.upsert.mockResolvedValue(subscription);

      const result = await service.subscribe("user-1", dto, "jest");

      expect(prisma.pushSubscription.upsert).toHaveBeenCalledWith({
        where: { endpoint: dto.endpoint },
        update: expect.objectContaining({
          userId: "user-1",
          p256dh: "p256dh-key",
          auth: "auth-secret",
        }),
        create: expect.objectContaining({
          userId: "user-1",
          endpoint: dto.endpoint,
          p256dh: "p256dh-key",
          auth: "auth-secret",
        }),
      });
      expect(result.endpoint).toBe(dto.endpoint);
    });

    it("rejects stealing a subscription owned by another user", async () => {
      prisma.pushSubscription.findUnique.mockResolvedValue({
        ...subscription,
        userId: "other-user",
      });

      await expect(service.subscribe("user-1", dto)).rejects.toThrow(
        "another account",
      );
      expect(prisma.pushSubscription.upsert).not.toHaveBeenCalled();
    });

    it("rejects an incomplete subscription", async () => {
      await expect(
        service.subscribe("user-1", { endpoint: "", keys: {} } as any),
      ).rejects.toThrow("Invalid push subscription");
    });
  });

  describe("unsubscribe", () => {
    it("only deletes a subscription owned by the user", async () => {
      prisma.pushSubscription.deleteMany.mockResolvedValue({ count: 1 });

      const result = await service.unsubscribe("user-1", dto.endpoint);

      expect(prisma.pushSubscription.deleteMany).toHaveBeenCalledWith({
        where: { userId: "user-1", endpoint: dto.endpoint },
      });
      expect(result.removed).toBe(true);
    });
  });

  describe("sendToUser", () => {
    it("deletes an expired subscription (410) and keeps the others", async () => {
      prisma.pushSubscription.findMany.mockResolvedValue([
        subscription,
        { ...subscription, id: "sub-row-2", endpoint: "https://push.example/def" },
      ]);
      (webpush.sendNotification as jest.Mock)
        .mockRejectedValueOnce(Object.assign(new Error("gone"), { statusCode: 410 }))
        .mockResolvedValueOnce({});

      const result = await service.sendToUser("user-1", {
        title: "Hello",
        body: "World",
      });

      expect(prisma.pushSubscription.deleteMany).toHaveBeenCalledWith({
        where: { endpoint: subscription.endpoint },
      });
      expect(result).toEqual({ sent: 1, removed: 1 });
    });

    it("retries once on a server error", async () => {
      prisma.pushSubscription.findMany.mockResolvedValue([subscription]);
      (webpush.sendNotification as jest.Mock)
        .mockRejectedValueOnce(Object.assign(new Error("boom"), { statusCode: 500 }))
        .mockResolvedValueOnce({});

      const result = await service.sendToUser("user-1", {
        title: "Hello",
        body: "World",
      });

      expect(webpush.sendNotification).toHaveBeenCalledTimes(2);
      expect(result).toEqual({ sent: 1, removed: 0 });
    });

    it("skips delivery when VAPID is not configured", async () => {
      (service as any).configured = false;

      const result = await service.sendToUser("user-1", {
        title: "Hello",
        body: "World",
      });

      expect(prisma.pushSubscription.findMany).not.toHaveBeenCalled();
      expect(result).toEqual({ sent: 0, removed: 0 });
    });
  });
});
