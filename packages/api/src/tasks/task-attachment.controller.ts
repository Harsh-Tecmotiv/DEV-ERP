import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  HttpCode,
  HttpStatus,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response } from "express";
import { MAX_ATTACHMENT_BYTES, Role } from "@erp/shared";
import { TaskAttachmentService, UploadedAttachment } from "./task-attachment.service";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Auth } from "../common/decorators/auth.decorator";
import { downloadHeader } from "./download-header";

@Controller("tasks")
export class TaskAttachmentController {
  constructor(private readonly taskAttachmentService: TaskAttachmentService) {}

  @Post(":id/attachments")
  @HttpCode(HttpStatus.CREATED)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  @UseInterceptors(
    FileInterceptor("file", { limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1, fields: 0 } }),
  )
  async uploadAttachment(
    @Param("id") id: string,
    @UploadedFile() file: UploadedAttachment | undefined,
    @CurrentUser() user: any,
  ) {
    return this.taskAttachmentService.uploadAttachment(id, file, user);
  }

  @Get(":id/attachments")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async listAttachments(@Param("id") id: string, @CurrentUser() user: any) {
    return this.taskAttachmentService.listAttachments(id, user);
  }

  @Get("attachments/:id/download")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async download(@Param("id") id: string, @CurrentUser() user: any, @Res() res: Response) {
    const file = await this.taskAttachmentService.getFile(id, user);
    // Always a download of opaque bytes: an uploaded HTML file must never
    // be rendered on this origin, whatever type the uploader claimed.
    res.setHeader("Content-Disposition", downloadHeader(file.fileName));
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.end(file.data);
  }

  @Delete("attachments/:id")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async deleteAttachment(@Param("id") id: string, @CurrentUser() user: any) {
    return this.taskAttachmentService.deleteAttachment(id, user);
  }
}
