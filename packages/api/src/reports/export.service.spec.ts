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
    (prisma as any).subtask ??= { findMany: jest.fn() };
    (prisma as any).taskBlocker.findMany ??= jest.fn();
    prisma.task.findMany.mockResolvedValue([]);
    prisma.subtask.findMany.mockResolvedValue([]);
    prisma.taskBlocker.findMany.mockResolvedValue([]);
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

  const rowsOf = (workbook: ExcelJS.Workbook, name: string) => {
    const sheet = workbook.getWorksheet(name)!;
    const headers = (sheet.getRow(1).values as string[]).slice(1);
    const rows: Record<string, any>[] = [];
    sheet.eachRow((row, n) => {
      if (n === 1) return;
      rows.push(
        Object.fromEntries(headers.map((h, i) => [h, row.getCell(i + 1).value])),
      );
    });
    return rows;
  };

  const exportReport = async (user: typeof admin, filters = {}) => {
    const { stream, buffer } = collector();
    await service.writeExport("work-report", user, filters, stream);
    return loadWorkbook(buffer());
  };

  const task = (extra: object) => ({
    assigneeId: "emp-1",
    assignee: { email: "jane.doe@erp.test" },
    project: { name: "Website" },
    priority: "HIGH",
    comments: [],
    ...extra,
  });

  it("has the four sheets with a frozen, filterable header", async () => {
    const workbook = await exportReport(admin);

    expect(workbook.worksheets.map((s) => s.name)).toEqual([
      "Summary",
      "Work done",
      "Still open",
      "Blockers",
    ]);
    for (const sheet of workbook.worksheets) {
      expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
      expect(sheet.autoFilter).toBeTruthy();
    }
  });

  it("splits finished and open work and totals it per person", async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: "emp-1", email: "jane.doe@erp.test" },
      { id: "emp-2", email: "idle@erp.test" },
    ]);
    prisma.task.findMany.mockResolvedValue([
      task({
        title: "Fix login",
        status: "COMPLETED",
        dueDate: new Date(2026, 11, 10),
        completedAt: new Date(2026, 11, 12, 9),
      }),
      task({
        title: "=HYPERLINK(1)",
        status: "IN_PROGRESS",
        dueDate: new Date(2020, 0, 1),
        comments: [{ content: "Halfway", createdAt: new Date(2026, 11, 20) }],
      }),
    ]);
    prisma.subtask.findMany.mockResolvedValue([
      task({
        title: "Write tests",
        status: "BLOCKED",
        task: { title: "Fix login", project: { name: "Website" } },
      }),
    ]);

    const workbook = await exportReport(admin);

    expect(rowsOf(workbook, "Summary")).toEqual([
      expect.objectContaining({ Person: "Idle", Completed: 0, Overdue: 0 }),
      expect.objectContaining({
        Person: "Jane Doe",
        Completed: 1,
        "In progress": 1,
        Blocked: 1,
        Overdue: 1,
      }),
    ]);
    const [done] = rowsOf(workbook, "Work done");
    expect(done["Completed on"]).toBeInstanceOf(Date);
    expect(done["Finished late"]).toBe("Yes");
    const open = rowsOf(workbook, "Still open");
    // Text that looks like a formula stays text.
    expect(open[0]).toMatchObject({
      Task: "=HYPERLINK(1)",
      Status: "In progress",
      Overdue: "Yes",
      "Latest comment": "Halfway",
    });
    expect(rowsOf(workbook, "Blockers")).toEqual([
      expect.objectContaining({ Subtask: "Write tests" }),
    ]);
  });

  it("limits a Sub-Admin to their own team", async () => {
    prisma.employeeProfile.findMany.mockResolvedValue([{ userId: "emp-1" }]);

    await exportReport(subAdmin);

    for (const query of [prisma.task.findMany, prisma.subtask.findMany]) {
      expect(query.mock.calls[0][0].where.assigneeId).toEqual({ in: ["emp-1"] });
    }
    expect(prisma.taskBlocker.findMany.mock.calls[0][0].where.task.assigneeId).toEqual(
      { in: ["emp-1"] },
    );
    await expect(
      exportReport(subAdmin, { assigneeId: "emp-9" }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      exportReport(subAdmin, { subAdminId: "sub-9" }),
    ).rejects.toThrow(ForbiddenException);
  });

  it("forbids employees from exporting anything", async () => {
    await expect(exportReport(employee)).rejects.toThrow(ForbiddenException);
  });

  it("leaves out archived projects and deactivated people", async () => {
    await exportReport(admin);

    const where = prisma.task.findMany.mock.calls[0][0].where;
    expect(where.project).toEqual({ status: { not: "ARCHIVED" } });
    expect(where.assignee).toEqual({ isActive: true });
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
});
