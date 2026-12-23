import { BadRequestException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { SETTING_DEFINITIONS, SettingsService } from "./settings.service";

describe("SettingsService", () => {
  let service: SettingsService;
  let prisma: typeof mockPrismaService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = mockPrismaService;
    prisma.systemSetting.findMany.mockResolvedValue([]);
    prisma.systemSetting.upsert.mockResolvedValue({});
    service = new SettingsService(mockPrismaService as unknown as PrismaService);
  });

  it("returns every definition with its default when nothing is stored", async () => {
    const result = await service.getAll();

    expect(result.settings).toHaveLength(Object.keys(SETTING_DEFINITIONS).length);
    expect(
      result.settings.find((s) => s.key === "organization.timezone")?.value,
    ).toBe("Asia/Kolkata");
  });

  it("prefers a stored value over the default", async () => {
    prisma.systemSetting.findMany.mockResolvedValue([
      { key: "organization.timezone", value: "Europe/Berlin", category: "Organization" },
    ]);

    const result = await service.getAll();

    expect(
      result.settings.find((s) => s.key === "organization.timezone")?.value,
    ).toBe("Europe/Berlin");
  });

  it("rejects an unknown key", async () => {
    await expect(
      service.update({ "not.a.setting": true }, "admin-1"),
    ).rejects.toThrow(BadRequestException);
  });

  it("rejects a value of the wrong type", async () => {
    await expect(
      service.update({ "organization.timezone": "Mars/Olympus" }, "admin-1"),
    ).rejects.toThrow(BadRequestException);
  });

  it("upserts valid values with the acting admin and returns merged settings", async () => {
    prisma.systemSetting.findMany.mockResolvedValue([
      { key: "organization.timezone", value: "Europe/Berlin", category: "Organization" },
    ]);

    const result = await service.update(
      { "organization.timezone": "Europe/Berlin" },
      "admin-1",
    );

    expect(prisma.systemSetting.upsert).toHaveBeenCalledWith({
      where: { key: "organization.timezone" },
      create: expect.objectContaining({
        key: "organization.timezone",
        value: "Europe/Berlin",
        updatedById: "admin-1",
      }),
      update: expect.objectContaining({
        value: "Europe/Berlin",
        updatedById: "admin-1",
      }),
    });
    expect(
      result.settings.find((s) => s.key === "organization.timezone")?.value,
    ).toBe("Europe/Berlin");
  });
});
