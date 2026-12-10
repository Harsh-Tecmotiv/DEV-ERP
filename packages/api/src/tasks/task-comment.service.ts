import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "../notifications/notification.service";
import { assertTaskAccess, TaskAccessUser } from "./task-access.helper";
import { Role, NotificationCategory } from "@erp/shared";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

interface CreateCommentInput {
  content: string;
}

@Injectable()
export class TaskCommentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  async createComment(taskId: string, data: CreateCommentInput, currentUser: CurrentUser) {
    if (!data.content || data.content.trim().length === 0) {
      throw new BadRequestException("Comment content is required");
    }

    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException("Task not found");
    }

    // Permission: only assignee, creator, or Admin/Sub-Admin with scope can comment
    if (currentUser.role === Role.EMPLOYEE && task.assigneeId !== currentUser.id) {
      throw new ForbiddenException("You can only comment on your own tasks");
    }

    const comment = await this.prisma.taskComment.create({
      data: {
        content: data.content.trim(),
        taskId,
        authorId: currentUser.id,
      },
      include: {
        author: { select: { id: true, email: true, role: true } },
      },
    });

    await this.prisma.taskActivity.create({
      data: {
        taskId,
        action: "COMMENT_ADDED",
        actorId: currentUser.id,
        metadata: { commentId: comment.id },
      },
    });

    // Notify the people the task concerns, never the author.
    const recipients = new Set<string>();
    if (task.assigneeId) recipients.add(task.assigneeId);
    if (task.createdById) recipients.add(task.createdById);
    recipients.delete(currentUser.id);

    if (recipients.size > 0) {
      await this.notificationService.notifyUsers([...recipients], {
        type: "TASK_COMMENT",
        category: NotificationCategory.TASK,
        title: "New comment on a task",
        content: `${currentUser.email} commented on "${task.title}": ${data.content
          .trim()
          .slice(0, 140)}`,
        link: `/tasks/${taskId}`,
        dedupeKey: `TASK_COMMENT:${comment.id}`,
      });
    }

    return comment;
  }

  async getComments(
    taskId: string,
    params?: { page?: number; limit?: number },
    currentUser?: TaskAccessUser,
  ) {
    if (currentUser) {
      await assertTaskAccess(this.prisma, taskId, currentUser);
    }
    const page = params?.page ?? 1;
    const limit = params?.limit ?? 20;

    const [comments, total] = await this.prisma.$transaction([
      this.prisma.taskComment.findMany({
        where: { taskId },
        orderBy: { createdAt: "asc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          author: { select: { id: true, email: true, role: true } },
        },
      }),
      this.prisma.taskComment.count({ where: { taskId } }),
    ]);

    return { comments, total, page, limit };
  }

  async deleteComment(commentId: string, currentUser: CurrentUser) {
    const comment = await this.prisma.taskComment.findUnique({
      where: { id: commentId },
      include: { task: true },
    });

    if (!comment) {
      throw new NotFoundException("Comment not found");
    }

    // Only author or Admin can delete
    if (comment.authorId !== currentUser.id && currentUser.role !== Role.ADMIN) {
      throw new ForbiddenException("You cannot delete this comment");
    }

    return this.prisma.taskComment.delete({ where: { id: commentId } });
  }
}
