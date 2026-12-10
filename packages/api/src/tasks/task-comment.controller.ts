import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { AuthGuard } from "../auth/guards/auth.guard";
import { Role } from "@erp/shared";
import { TaskCommentService } from "./task-comment.service";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Auth } from "../common/decorators/auth.decorator";
import { z } from "zod";

const createCommentSchema = z.object({
  content: z.string().min(1, "Comment content is required"),
});

@Controller("tasks")
export class TaskCommentController {
  constructor(private readonly taskCommentService: TaskCommentService) {}

  @Post(":id/comments")
  @HttpCode(HttpStatus.CREATED)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async createComment(
    @Param("id") id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const data = createCommentSchema.parse(body);
    return this.taskCommentService.createComment(id, data, user);
  }

  @Get(":id/comments")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async listComments(@Param("id") id: string, @CurrentUser() user: any) {
    return this.taskCommentService.getComments(id, undefined, user);
  }

  @Delete("comments/:id")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async deleteComment(@Param("id") id: string, @CurrentUser() user: any) {
    return this.taskCommentService.deleteComment(id, user);
  }
}
