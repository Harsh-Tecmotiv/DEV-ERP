import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { assertTaskAccess, TaskAccessUser } from "./task-access.helper";
import { Role } from "@erp/shared";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

interface UploadAttachmentInput {
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType?: string;
}

@Injectable()
export class TaskAttachmentService {
  constructor(private readonly prisma: PrismaService) {}

  async uploadAttachment(
    taskId: string,
    data: UploadAttachmentInput,
    currentUser: CurrentUser,
  ) {
    if (!data.fileName || data.fileName.trim().length === 0) {
      throw new BadRequestException("File name is required");
    }

    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException("Task not found");
    }

    // Permission: only assignee, creator, or Admin/Sub-Admin with scope can upload
    if (
      currentUser.role === Role.EMPLOYEE &&
      task.assigneeId !== currentUser.id
    ) {
      throw new ForbiddenException("You can only attach files to your own tasks");
    }

    const attachment = await this.prisma.taskAttachment.create({
      data: {
        fileName: data.fileName.trim(),
        filePath: data.filePath,
        fileSize: data.fileSize,
        mimeType: data.mimeType || null,
        taskId,
        uploadedById: currentUser.id,
      },
      include: {
        uploadedBy: { select: { id: true, email: true } },
      },
    });

    await this.prisma.taskActivity.create({
      data: {
        taskId,
        action: "ATTACHMENT_ADDED",
        actorId: currentUser.id,
        metadata: { attachmentId: attachment.id, fileName: data.fileName },
      },
    });

    return attachment;
  }

  async listAttachments(taskId: string, currentUser?: TaskAccessUser) {
    if (currentUser) {
      await assertTaskAccess(this.prisma, taskId, currentUser);
    }
    const attachments = await this.prisma.taskAttachment.findMany({
      where: { taskId },
      orderBy: { uploadedAt: "desc" },
      include: {
        uploadedBy: { select: { id: true, email: true } },
      },
    });

    return { attachments };
  }

  async deleteAttachment(attachmentId: string, currentUser: CurrentUser) {
    const attachment = await this.prisma.taskAttachment.findUnique({
      where: { id: attachmentId },
      include: { task: true },
    });

    if (!attachment) {
      throw new NotFoundException("Attachment not found");
    }

    // Only uploader or Admin can delete
    if (
      attachment.uploadedById !== currentUser.id &&
      currentUser.role !== Role.ADMIN
    ) {
      throw new ForbiddenException("You cannot delete this attachment");
    }

    return this.prisma.taskAttachment.delete({ where: { id: attachmentId } });
  }
}
