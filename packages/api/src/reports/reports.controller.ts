import { Controller, Get, Query, Res } from "@nestjs/common";
import { Response } from "express";
import { z } from "zod";
import { ReportExportType, Role, addDays, dateKey } from "@erp/shared";
import { Auth } from "../common/decorators/auth.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ReportFilters, ReportScope, ReportsService } from "./reports.service";
import { ExportService } from "./export.service";
import { orgClock } from "../common/org-time";
import { PrismaService } from "../prisma/prisma.service";

const EXPORT_TYPES = [
  ReportExportType.WORK_REPORT,
  ReportExportType.EMPLOYEES,
] as const;

const exportQuerySchema = z.object({
  type: z.enum(EXPORT_TYPES).default(ReportExportType.WORK_REPORT),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  assigneeId: z.string().optional(),
  subAdminId: z.string().optional(),
  status: z.string().optional(),
  priority: z.string().optional(),
});

function readFilters(query: any): ReportFilters {
  return {
    startDate: query.startDate,
    endDate: query.endDate,
    assigneeId: query.assigneeId,
    subAdminId: query.subAdminId,
    status: query.status,
    priority: query.priority,
  };
}

@Controller("reports")
export class ReportsController {
  constructor(
    private readonly reportsService: ReportsService,
    private readonly exportService: ExportService,
    private readonly prisma: PrismaService,
  ) {}

  private scopeFor(user: any, query: any): ReportScope {
    if (user.role === Role.EMPLOYEE) return "me";
    if (user.role === Role.SUB_ADMIN) return "team";
    return query.subAdminId ? "team" : "org";
  }

  @Get("overview")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async overview(@CurrentUser() user: any, @Query() query: any) {
    return this.reportsService.getOverview(
      user,
      this.scopeFor(user, query),
      readFilters(query),
    );
  }

  @Get("analytics")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async analytics(@CurrentUser() user: any, @Query() query: any) {
    return this.reportsService.getAnalytics(
      user,
      this.scopeFor(user, query),
      readFilters(query),
    );
  }

  @Get("export")
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async export(
    @CurrentUser() user: any,
    @Query() query: any,
    @Res() res: Response,
  ) {
    const parsed = exportQuerySchema.parse(query);
    // Permission errors must be JSON responses, before any file headers.
    this.exportService.assertCanExport(user);

    const filters: ReportFilters = {
      startDate: parsed.startDate,
      endDate: parsed.endDate,
      assigneeId: parsed.assigneeId,
      subAdminId: parsed.subAdminId,
      status: parsed.status,
      priority: parsed.priority,
    };

    // Reject another team's ids here too, before the file starts.
    await this.reportsService.resolveScope(user, filters);

    const { today } = await orgClock(this.prisma);
    const { start, end } = this.reportsService.resolveRange(filters, today);
    const filename =
      parsed.type === ReportExportType.WORK_REPORT
        ? `work-report-${dateKey(start)}-to-${dateKey(addDays(end, -1))}.xlsx`
        : `employees-${dateKey(today)}.xlsx`;

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);

    try {
      await this.exportService.writeExport(parsed.type, user, filters, res);
    } catch (err) {
      if (!res.headersSent) throw err;
      res.destroy(err as Error);
      return;
    }
    if (!res.writableEnded) {
      res.end();
    }
  }
}
