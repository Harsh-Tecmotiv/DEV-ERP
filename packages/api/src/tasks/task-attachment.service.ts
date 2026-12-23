import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { assertTaskAccess, TaskAccessUser } from "./task-access.helper";
import { MAX_ATTACHMENT_BYTES, Role } from "@erp/shared";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

export interface UploadedAttachment {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const MAX_ATTACHMENTS_PER_TASK = 20;

/** Everything except the file itself, which only the download route returns. */
export const ATTACHMENT_SELECT = {
  id: true,
  fileName: true,
  fileSize: true,
  mimeType: true,
  uploadedAt: true,
  uploadedById: true,
  uploadedBy: { select: { id: true, email: true } },
} as const;

@Injectable()
export class TaskAttachmentService {
  constructor(private readonly prisma: PrismaService) {}

  async uploadAttachment(
    taskId: string,
    file: UploadedAttachment | undefined,
    currentUser: CurrentUser,
  ) {
    if (!file || file.size === 0) {
      throw new BadRequestException("Choose a file that is not empty");
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException("Files can be at most 5 MB");
    }

    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException("Task not found");
    }
    await assertTaskAccess(this.prisma, task, currentUser);

    if (
      (await this.prisma.taskAttachment.count({ where: { taskId } })) >=
      MAX_ATTACHMENTS_PER_TASK
    ) {
      throw new BadRequestException(`A task can hold ${MAX_ATTACHMENTS_PER_TASK} files`);
    }

    // The upload parser reads names as latin1; browsers send UTF-8
    const fileName =
      Buffer.from(file.originalname, "latin1").toString("utf8").trim().slice(0, 200) || "file";

    const attachment = await this.prisma.taskAttachment.create({
      data: {
        fileName,
        data: file.buffer,
        fileSize: file.size,
        mimeType: file.mimetype || null,
        taskId,
        uploadedById: currentUser.id,
      },
      select: ATTACHMENT_SELECT,
    });

    await this.prisma.taskActivity.create({
      data: {
        taskId,
        action: "ATTACHMENT_ADDED",
        actorId: currentUser.id,
        metadata: { attachmentId: attachment.id, fileName },
      },
    });

    return attachment;
  }

  async listAttachments(taskId: string, currentUser: TaskAccessUser) {
    await assertTaskAccess(this.prisma, taskId, currentUser);
    const attachments = await this.prisma.taskAttachment.findMany({
      where: { taskId },
      orderBy: { uploadedAt: "desc" },
      select: ATTACHMENT_SELECT,
    });

    return { attachments };
  }

  async getFile(attachmentId: string, currentUser: TaskAccessUser) {
    const attachment = await this.prisma.taskAttachment.findUnique({
      where: { id: attachmentId },
      select: { taskId: true, fileName: true, data: true },
    });
    if (!attachment) {
      throw new NotFoundException("Attachment not found");
    }
    await assertTaskAccess(this.prisma, attachment.taskId, currentUser);
    return { fileName: attachment.fileName, data: Buffer.from(attachment.data) };
  }

  async deleteAttachment(attachmentId: string, currentUser: CurrentUser) {
    const attachment = await this.prisma.taskAttachment.findUnique({
      where: { id: attachmentId },
      select: { taskId: true, uploadedById: true },
    });

    if (!attachment) {
      throw new NotFoundException("Attachment not found");
    }

    // Only the uploader (while they can still see the task) or an Admin
    await assertTaskAccess(this.prisma, attachment.taskId, currentUser);
    if (
      attachment.uploadedById !== currentUser.id &&
      currentUser.role !== Role.ADMIN
    ) {
      throw new ForbiddenException("You cannot delete this attachment");
    }

    await this.prisma.taskAttachment.delete({
      where: { id: attachmentId },
      select: { id: true },
    });
    return { id: attachmentId };
  }
}
