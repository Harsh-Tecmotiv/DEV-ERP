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
import { TaskAttachmentService } from "./task-attachment.service";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Auth } from "../common/decorators/auth.decorator";
import { z } from "zod";

const uploadAttachmentSchema = z.object({
  fileName: z.string().min(1, "File name is required"),
  filePath: z.string().min(1, "File path is required"),
  fileSize: z.number().positive("File size must be positive"),
  mimeType: z.string().optional(),
});

@Controller("tasks")
export class TaskAttachmentController {
  constructor(private readonly taskAttachmentService: TaskAttachmentService) {}

  @Post(":id/attachments")
  @HttpCode(HttpStatus.CREATED)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async uploadAttachment(
    @Param("id") id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const data = uploadAttachmentSchema.parse(body);
    return this.taskAttachmentService.uploadAttachment(id, data, user);
  }

  @Get(":id/attachments")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async listAttachments(@Param("id") id: string, @CurrentUser() user: any) {
    return this.taskAttachmentService.listAttachments(id, user);
  }

  @Delete("attachments/:id")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async deleteAttachment(@Param("id") id: string, @CurrentUser() user: any) {
    return this.taskAttachmentService.deleteAttachment(id, user);
  }
}
