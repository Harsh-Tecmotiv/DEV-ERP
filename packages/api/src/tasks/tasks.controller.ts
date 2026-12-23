import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { AuthGuard } from "../auth/guards/auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Role, calendarDateSchema } from "@erp/shared";
import { TasksService } from "./tasks.service";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Auth } from "../common/decorators/auth.decorator";
import { createTaskSchema, updateTaskSchema } from "@erp/shared";
import { z } from "zod";

const statusChangeSchema = z.object({
  status: z.enum(["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"]),
  overrideIncompleteSubtasks: z.boolean().optional(),
  incompleteSubtasksOverrideReason: z.string().max(500).optional(),
});

const createExtendedTaskSchema = z.object({
  projectId: z.string().uuid("Project is required"),
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
  difficultyGrade: z.enum(["A", "B", "C", "D", "E"]).optional().nullable(),
  startDate: calendarDateSchema.optional().nullable(),
  dueDate: calendarDateSchema.optional().nullable(),
  estimatedEffort: z.number().positive().optional(),
  assigneeId: z.string().uuid("Invalid assignee"),
  acknowledgeWorkloadWarning: z.boolean().optional(),
  workloadOverrideReason: z.string().max(500).optional(),
});

@Controller("tasks")
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async list(@CurrentUser() user: any, @Query() query: any) {
    return this.tasksService.findAll(user, {
      projectId: query.projectId,
      status: query.status,
      priority: query.priority,
      assigneeId: query.assigneeId,
      createdById: query.createdById,
      assigneeIds: query.assigneeIds
        ? Array.isArray(query.assigneeIds)
          ? query.assigneeIds
          : [query.assigneeIds]
        : undefined,
      page: query.page ? Number(query.page) : 1,
      limit: query.limit ? Number(query.limit) : 20,
    });
  }

  @Get(":id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async getOne(@Param("id") id: string, @CurrentUser() user: any) {
    return this.tasksService.findOne(id, user);
  }

  @Get(":id/activities")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async getActivities(@Param("id") id: string, @CurrentUser() user: any) {
    return this.tasksService.getActivities(id, user);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async create(@Body() body: any, @CurrentUser() user: any) {
    // Support both basic and extended task creation
    const hasExtendedFields =
      body.startDate !== undefined ||
      body.dueDate !== undefined ||
      body.estimatedEffort !== undefined;

    if (hasExtendedFields) {
      const parsed = createExtendedTaskSchema.parse(body);
      return this.tasksService.createExtended(parsed, user);
    }

    const parsed = createTaskSchema
      .extend({ projectId: z.string().uuid("Project is required") })
      .parse(body);
    return this.tasksService.create(parsed, user);
  }

  @Patch(":id/status")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async changeStatus(
    @Param("id") id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const parsed = statusChangeSchema.parse(body);
    return this.tasksService.updateStatus(id, parsed.status, user, {
      overrideIncompleteSubtasks: parsed.overrideIncompleteSubtasks,
      incompleteSubtasksOverrideReason: parsed.incompleteSubtasksOverrideReason,
    });
  }

  @Patch(":id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async update(@Param("id") id: string, @Body() body: any, @CurrentUser() user: any) {
    const parsed = updateTaskSchema.parse(body);
    return this.tasksService.update(id, parsed, user);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async remove(@Param("id") id: string, @CurrentUser() user: any) {
    return this.tasksService.remove(id, user);
  }
}
