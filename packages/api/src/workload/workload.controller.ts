import { Controller, Get, Query } from "@nestjs/common";
import { DifficultyGrade, Role } from "@erp/shared";
import { z } from "zod";
import { Auth } from "../common/decorators/auth.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { WorkloadService } from "./workload.service";

const assessQuerySchema = z.object({
  assigneeId: z.string().uuid("Invalid assigneeId"),
  difficultyGrade: z.enum(["A", "B", "C", "D", "E"]).optional(),
  excludeTaskId: z.string().uuid().optional(),
  excludeSubtaskId: z.string().uuid().optional(),
});

@Controller("workload")
export class WorkloadController {
  constructor(private readonly workloadService: WorkloadService) {}

  @Get("config")
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async getConfig() {
    return this.workloadService.getConfig();
  }

  @Get("assess")
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async assess(@CurrentUser() user: any, @Query() query: any) {
    const parsed = assessQuerySchema.parse(query);
    return this.workloadService.assessAssignment(parsed.assigneeId, user, {
      difficultyGrade: parsed.difficultyGrade as DifficultyGrade | undefined,
      excludeTaskId: parsed.excludeTaskId,
      excludeSubtaskId: parsed.excludeSubtaskId,
    });
  }

  @Get("overview")
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async overview(@CurrentUser() user: any) {
    return this.workloadService.getOverview(user);
  }
}
