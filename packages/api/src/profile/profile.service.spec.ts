import { NotFoundException } from "@nestjs/common";
import { notificationPreferencesSchema } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { ProfileService } from "./profile.service";

describe("ProfileService", () => {
  let service: ProfileService;
  let prisma: typeof mockPrismaService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = mockPrismaService;
    service = new ProfileService(mockPrismaService as unknown as PrismaService);
  });

  it("reads the profile without ever selecting the password hash", async () => {
    prisma.user.findUnique.mockResolvedValue({ id: "u1", email: "e@x.test" });

    await service.getProfile("u1");

    const args = prisma.user.findUnique.mock.calls[0][0];
    expect(args.where).toEqual({ id: "u1" });
    expect(args.select).not.toHaveProperty("passwordHash");
    expect(args.select).toHaveProperty("notificationPreferences");
  });

  it("throws when the user does not exist", async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.getProfile("missing")).rejects.toThrow(
      NotFoundException,
    );
  });

  it("updates only the current user's own account", async () => {
    prisma.user.update.mockResolvedValue({ id: "u1" });

    await service.updateProfile("u1", {
      avatarUrl: "https://example.com/avatar.png",
      notificationPreferences: { push: false },
    });

    const args = prisma.user.update.mock.calls[0][0];
    expect(args.where).toEqual({ id: "u1" });
    expect(args.data.avatarUrl).toBe("https://example.com/avatar.png");
    expect(args.data.notificationPreferences).toEqual({ push: false });
  });

  it("validates notification preferences", () => {
    expect(notificationPreferencesSchema.safeParse({ email: false, push: true }).success).toBe(true);
    expect(notificationPreferencesSchema.safeParse({ email: "yes" }).success).toBe(false);
  });
});
