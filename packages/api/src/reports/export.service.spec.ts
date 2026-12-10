import { Writable } from "stream";
import * as ExcelJS from "exceljs";
import { ForbiddenException } from "@nestjs/common";
import { Role } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import { ReportsService } from "./reports.service";
import { ExportService } from "./export.service";

function collector() {
  const chunks: Buffer[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      chunks.push(Buffer.from(chunk));
      done();
    },
  });
  return {
    stream,
    buffer: () => Buffer.concat(chunks),
  };
}

async function loadWorkbook(buffer: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  return workbook;
}

describe("ExportService", () => {
  let service: ExportService;
  let reportsService: ReportsService;
  let prisma: typeof mockPrismaService;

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
    prisma.task.findMany.mockResolvedValue([]);
    prisma.dailyReport.findMany.mockResolvedValue([]);
    prisma.user.findMany.mockResolvedValue([]);
    prisma.employeeProfile.findMany.mockResolvedValue([]);
    reportsService = new ReportsService(
      mockPrismaService as unknown as PrismaService,
    );
    service = new ExportService(
      mockPrismaService as unknown as PrismaService,
      reportsService,
    );
  });

  it("writes a Tasks worksheet with styled headers and real date cells", async () => {
    prisma.task.findMany.mockResolvedValue([
      {
        id: "t1",
        taskIdentifier: "TASK-0001",
        title: "Fix login",
        status: "IN_PROGRESS",
        priority: "HIGH",
        assignee: { id: "emp-1", email: "emp@erp.test" },
        createdBy: { id: "admin-1", email: "admin@erp.test" },
        startDate: new Date(2026, 11, 1),
        dueDate: new Date(2026, 11, 10),
        completedAt: null,
        estimatedEffort: 4,
        createdAt: new Date(2026, 11, 1, 9),
      },
    ]);
    const { stream, buffer } = collector();

    await service.writeExport("tasks", admin, {}, stream);

    const workbook = await loadWorkbook(buffer());
    const sheet = workbook.getWorksheet("Tasks")!;
    expect(sheet.getRow(1).getCell(1).value).toBe("Task ID");
    expect(sheet.getRow(1).font?.bold).toBe(true);
    expect(sheet.getRow(1).fill).toEqual(
      expect.objectContaining({ type: "pattern" }),
    );
    expect(sheet.getRow(2).getCell(7).value).toBe("admin@erp.test");
    expect(sheet.getRow(2).getCell(8).value).toBeInstanceOf(Date);
    expect(sheet.getRow(2).getCell(1).value).toBe("TASK-0001");
  });

  it("forbids employees from exporting employee records", async () => {
    const { stream } = collector();

    await expect(
      service.writeExport("employees", employee, {}, stream),
    ).rejects.toThrow(ForbiddenException);
  });

  it("forbids employees from exporting team progress", async () => {
    const { stream } = collector();

    await expect(
      service.writeExport("team-progress", employee, {}, stream),
    ).rejects.toThrow(ForbiddenException);
  });

  it("scopes a Sub-Admin task export to the team", async () => {
    prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);
    const { stream } = collector();

    await service.writeExport("tasks", subAdmin, {}, stream);

    expect(prisma.task.findMany.mock.calls[0][0].where.assigneeId).toEqual({
      in: ["emp-1"],
    });
  });

  it("never selects password hashes for employee records", async () => {
    const { stream } = collector();

    await service.writeExport("employees", admin, {}, stream);

    expect(prisma.user.findMany.mock.calls[0][0].select).not.toHaveProperty(
      "passwordHash",
    );
  });

  it("reads every batch until a short page arrives", async () => {
    const fetchPage = jest
      .fn()
      .mockResolvedValueOnce([0, 1])
      .mockResolvedValueOnce([2]);
    const seen: number[] = [];

    const total = await service.streamPages(
      fetchPage,
      (row) => seen.push(row),
      2,
    );

    expect(seen).toEqual([0, 1, 2]);
    expect(total).toBe(3);
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage).toHaveBeenNthCalledWith(1, 0, 2);
    expect(fetchPage).toHaveBeenNthCalledWith(2, 2, 2);
  });

  it("writes a Team Progress worksheet for managers", async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: "emp-1", email: "emp@erp.test" },
    ]);
    const { stream, buffer } = collector();

    await service.writeExport("team-progress", subAdmin, {}, stream);

    const workbook = await loadWorkbook(buffer());
    expect(workbook.getWorksheet("Team Progress")).toBeTruthy();
  });
});
