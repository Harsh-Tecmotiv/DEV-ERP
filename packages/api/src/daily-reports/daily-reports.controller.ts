import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { Role, DailyReportStatus } from "@erp/shared";
import { DailyReportsService } from "./daily-reports.service";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Auth } from "../common/decorators/auth.decorator";
import { z } from "zod";

const createDraftSchema = z.object({
  reportDate: z.string().optional(),
  projectId: z.string().uuid().optional().nullable(),
  taskId: z.string().uuid().optional().nullable(),
  subtaskId: z.string().uuid().optional().nullable(),
  tasksWorkedOn: z.string().optional(),
  completedWork: z.string().optional(),
  workInProgress: z.string().optional(),
  pendingWork: z.string().optional(),
  blockers: z.string().optional(),
  plannedWork: z.string().optional(),
  attachments: z.array(z.any()).optional(),
});

const reviewSchema = z.object({
  action: z.enum([DailyReportStatus.REVIEWED, "CLARIFICATION_REQUESTED"]),
  comment: z.string().optional(),
});

function readFilters(query: any) {
  return {
    userId: query.userId || undefined,
    userIds: query.userIds
      ? Array.isArray(query.userIds)
        ? query.userIds
        : [query.userIds]
      : undefined,
    subAdminId: query.subAdminId || undefined,
    status: query.status || undefined,
    startDate: query.startDate || undefined,
    endDate: query.endDate || undefined,
    reportDate: query.reportDate || undefined,
    search: query.search || undefined,
    page: query.page ? Number(query.page) : 1,
    limit: query.limit ? Number(query.limit) : 20,
  };
}

@Controller("daily-reports")
export class DailyReportsController {
  constructor(private readonly dailyReportsService: DailyReportsService) {}

  @Get()
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async list(@CurrentUser() user: any, @Query() query: any) {
    return this.dailyReportsService.findAll(user, readFilters(query));
  }

  @Get("dashboard")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async dashboard(@CurrentUser() user: any) {
    return this.dailyReportsService.getDashboardStats(user);
  }

  @Get("export")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async export(@CurrentUser() user: any, @Query() query: any) {
    return this.dailyReportsService.exportReports(user, readFilters(query));
  }

  @Get(":id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async getOne(@Param("id") id: string, @CurrentUser() user: any) {
    return this.dailyReportsService.getReportById(id, user);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async createDraft(@Body() body: any, @CurrentUser() user: any) {
    const parsed = createDraftSchema.parse(body);
    return this.dailyReportsService.createDraft(parsed, user);
  }

  @Patch(":id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async update(
    @Param("id") id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const parsed = createDraftSchema.parse(body);
    return this.dailyReportsService.updateDraft(id, parsed, user);
  }

  @Post(":id/submit")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async submit(@Param("id") id: string, @CurrentUser() user: any) {
    return this.dailyReportsService.submitReport(id, user);
  }

  @Post(":id/review")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async review(
    @Param("id") id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const parsed = reviewSchema.parse(body);
    return this.dailyReportsService.reviewReport(id, parsed, user);
  }
}
