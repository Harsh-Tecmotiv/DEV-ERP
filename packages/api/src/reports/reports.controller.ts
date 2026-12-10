import { Controller, Get, Query, Res } from "@nestjs/common";
import { Response } from "express";
import { z } from "zod";
import { ReportExportType, Role } from "@erp/shared";
import { Auth } from "../common/decorators/auth.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ReportFilters, ReportScope, ReportsService } from "./reports.service";
import { ExportService } from "./export.service";

const EXPORT_TYPES = [
  ReportExportType.EMPLOYEES,
  ReportExportType.TASKS,
  ReportExportType.DAILY_REPORTS,
  ReportExportType.BLOCKED_TASKS,
  ReportExportType.TEAM_PROGRESS,
  ReportExportType.DATE_SUMMARIES,
] as const;

const exportQuerySchema = z.object({
  type: z.enum(EXPORT_TYPES),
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
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async export(
    @CurrentUser() user: any,
    @Query() query: any,
    @Res() res: Response,
  ) {
    const parsed = exportQuerySchema.parse(query);
    // Permission errors must be JSON responses, before any file headers.
    this.exportService.assertCanExport(parsed.type, user);

    const filters: ReportFilters = {
      startDate: parsed.startDate,
      endDate: parsed.endDate,
      assigneeId: parsed.assigneeId,
      subAdminId: parsed.subAdminId,
      status: parsed.status,
      priority: parsed.priority,
    };

    const filename = `erp-${parsed.type}-${new Date().toISOString().slice(0, 10)}.xlsx`;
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
