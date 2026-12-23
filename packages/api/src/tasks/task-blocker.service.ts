import {
  Injectable,
  Logger,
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

interface BlockTaskInput {
  reason: string;
  blockedByPerson: string;
  description?: string;
}

@Injectable()
export class TaskBlockerService {
  private readonly logger = new Logger(TaskBlockerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  async blockTask(taskId: string, data: BlockTaskInput, currentUser: CurrentUser) {
    if (!data.reason || data.reason.trim().length === 0) {
      throw new BadRequestException("blocker reason is required");
    }
    if (!data.blockedByPerson || data.blockedByPerson.trim().length === 0) {
      throw new BadRequestException("blocked by person is required");
    }

    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: {
        assignee: {
          select: { id: true, email: true, role: true, employeeProfile: true },
        },
        createdBy: { select: { id: true, email: true, role: true } },
        blockers: {
          where: { resolvedDate: null },
          take: 1,
        },
      },
    });

    if (!task) {
      throw new NotFoundException("Task not found");
    }

    // Permission: only the assignee can block their own task, or Admin/Sub-Admin with scope
    if (currentUser.role === Role.EMPLOYEE) {
      if (task.assigneeId !== currentUser.id) {
        throw new ForbiddenException("You can only block your own tasks");
      }
    } else if (currentUser.role === Role.SUB_ADMIN) {
      if (
        task.assigneeId !== currentUser.id &&
        task.assignee?.employeeProfile?.subAdminId !== currentUser.id &&
        task.assignee?.employeeProfile?.reportingManagerId !== currentUser.id
      ) {
        throw new ForbiddenException("You can only block tasks of your team members");
      }
    }

    if (task.status === "COMPLETED") {
      throw new BadRequestException("A completed task cannot be blocked");
    }

    // Cannot block an already blocked task
    if (task.status === "BLOCKED") {
      throw new BadRequestException("already blocked");
    }

    // Create blocker record and update task status in a transaction
    const [blocker, updatedTask] = await this.prisma.$transaction([
      this.prisma.taskBlocker.create({
        data: {
          taskId,
          reason: data.reason.trim(),
          blockedByPerson: data.blockedByPerson.trim(),
          description: data.description?.trim() || null,
          blockedDate: new Date(),
        },
      }),
      this.prisma.task.update({
        where: { id: taskId },
        data: { status: "BLOCKED" },
      }),
      this.prisma.taskActivity.create({
        data: {
          taskId,
          action: "TASK_BLOCKED",
          actorId: currentUser.id,
          metadata: {
            reason: data.reason.trim(),
            blockedByPerson: data.blockedByPerson.trim(),
          },
        },
      }),
    ]);

    // Notify the manager and the assignee, never the person who acted.
    const managerId =
      task.assignee?.employeeProfile?.reportingManagerId || task.createdById;
    const recipients = new Set<string>();
    if (managerId) recipients.add(managerId);
    if (task.assigneeId) recipients.add(task.assigneeId);
    recipients.delete(currentUser.id);

    try {
      await Promise.all(
        [...recipients].map((userId) =>
          this.notificationService.createNotification({
            userId,
            type: "TASK_BLOCKED",
            category: NotificationCategory.BLOCKER,
            title:
              userId === task.assigneeId
                ? "Your Task is Blocked"
                : "Task Blocked",
            content:
              userId === task.assigneeId
                ? `Task "${task.title}" (${task.taskIdentifier}) is blocked. Reason: ${data.reason}. Blocked by: ${data.blockedByPerson}`
                : `Task "${task.title}" (${task.taskIdentifier}) has been blocked by ${currentUser.email}. Reason: ${data.reason}`,
            link: `/tasks/${taskId}`,
          }),
        ),
      );
    } catch (err: any) {
      this.logger.warn(
        `Could not notify about blocked task ${taskId}: ${err?.message ?? err}`,
      );
    }

    return updatedTask;
  }

  async resolveBlocker(taskId: string, currentUser: CurrentUser) {
    const resolvedById = currentUser.id;
    const activeBlocker = await this.prisma.taskBlocker.findFirst({
      where: { taskId, resolvedDate: null },
      include: {
        task: {
          include: {
            assignee: {
              select: { id: true, email: true, employeeProfile: true },
            },
            createdBy: { select: { id: true, email: true } },
          },
        },
      },
    });

    if (!activeBlocker) {
      throw new NotFoundException("no active blocker");
    }

    // Permission: resolver must be the assignee, creator, team manager, or Admin
    const task = activeBlocker.task;
    const isAssignee = task.assigneeId === resolvedById;
    const profile = task.assignee?.employeeProfile;
    const isManager =
      currentUser.role === Role.ADMIN ||
      profile?.reportingManagerId === resolvedById ||
      profile?.subAdminId === resolvedById;
    const isCreator = task.createdById === resolvedById;

    if (!isAssignee && !isManager && !isCreator) {
      throw new ForbiddenException("You cannot resolve this blocker");
    }

    // Resolve blocker and move task back to TODO (Pending) in a transaction
    const [updatedBlocker, updatedTask] = await this.prisma.$transaction([
      this.prisma.taskBlocker.update({
        where: { id: activeBlocker.id },
        data: {
          resolvedDate: new Date(),
          resolvedById,
        },
      }),
      this.prisma.task.update({
        where: { id: taskId },
        data: { status: "TODO" },
      }),
      this.prisma.taskActivity.create({
        data: {
          taskId,
          action: "BLOCKER_RESOLVED",
          actorId: resolvedById,
          metadata: {
            resolvedById,
            previousStatus: "BLOCKED",
          },
        },
      }),
    ]);

    // Notify the assignee that the blocker is resolved (unless they did it).
    if (task.assigneeId && task.assigneeId !== resolvedById) {
      try {
        await this.notificationService.createNotification({
          userId: task.assigneeId,
          type: "BLOCKER_RESOLVED",
          category: NotificationCategory.BLOCKER,
          title: "Blocker Resolved",
          content: `The blocker on task "${task.title}" (${task.taskIdentifier}) has been resolved. Task is back to Pending.`,
          link: `/tasks/${taskId}`,
        });
      } catch (err: any) {
        this.logger.warn(
          `Could not notify about resolved blocker ${taskId}: ${err?.message ?? err}`,
        );
      }
    }

    return updatedTask;
  }

  async getBlockerHistory(taskId: string, currentUser?: TaskAccessUser) {
    if (currentUser) {
      await assertTaskAccess(this.prisma, taskId, currentUser);
    }
    return this.prisma.taskBlocker.findMany({
      where: { taskId },
      orderBy: { blockedDate: "desc" },
      include: {
        resolvedBy: { select: { id: true, email: true } },
      },
    });
  }
}
