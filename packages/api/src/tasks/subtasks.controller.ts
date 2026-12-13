import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import {
  Role,
  TaskStatus,
  createSubtaskSchema,
  updateSubtaskSchema,
} from "@erp/shared";
import { z } from "zod";
import { Auth } from "../common/decorators/auth.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { SubtasksService } from "./subtasks.service";

const statusSchema = z.object({
  status: z.enum(["TODO", "IN_PROGRESS", "BLOCKED", "COMPLETED"]),
});

const commentSchema = z.object({
  content: z.string().min(1, "Comment content is required").max(2000),
});

@Controller()
export class SubtasksController {
  constructor(private readonly subtasksService: SubtasksService) {}

  @Get("tasks/:taskId/subtasks")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async listByTask(@Param("taskId") taskId: string, @CurrentUser() user: any) {
    return this.subtasksService.findByTask(taskId, user);
  }

  @Post("tasks/:taskId/subtasks")
  @HttpCode(HttpStatus.CREATED)
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async create(
    @Param("taskId") taskId: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const parsed = createSubtaskSchema.parse(body);
    return this.subtasksService.create(taskId, parsed, user);
  }

  @Patch("subtasks/:id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async update(
    @Param("id") id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const parsed = updateSubtaskSchema.parse(body);
    return this.subtasksService.update(id, parsed, user);
  }

  @Patch("subtasks/:id/status")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async updateStatus(
    @Param("id") id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const parsed = statusSchema.parse(body);
    return this.subtasksService.update(
      id,
      { status: parsed.status as TaskStatus },
      user,
    );
  }

  @Get("subtasks/:id/comments")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async getComments(@Param("id") id: string, @CurrentUser() user: any) {
    return this.subtasksService.getComments(id, user);
  }

  @Post("subtasks/:id/comments")
  @HttpCode(HttpStatus.CREATED)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async addComment(
    @Param("id") id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const parsed = commentSchema.parse(body);
    return this.subtasksService.addComment(id, parsed.content, user);
  }

  @Delete("subtasks/:id")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async remove(@Param("id") id: string, @CurrentUser() user: any) {
    return this.subtasksService.remove(id, user);
  }
}
