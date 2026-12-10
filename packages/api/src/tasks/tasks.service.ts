import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "../notifications/notification.service";
import { assertTaskAccess } from "./task-access.helper";
import {
  TaskStatus,
  TaskPriority,
  Role,
  NotificationCategory,
} from "@erp/shared";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

interface TaskFilters {
  status?: TaskStatus;
  priority?: TaskPriority;
  assigneeId?: string;
  createdById?: string;
  page?: number;
  limit?: number;
  assigneeIds?: string[]; // for scope filtering
}

interface CreateTaskInput {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string | null;
  assigneeId: string;
}

interface CreateExtendedTaskInput {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  startDate?: string | null;
  dueDate?: string | null;
  estimatedEffort?: number;
  assigneeId: string;
}

interface UpdateTaskInput {
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  startDate?: string | null;
  dueDate?: string | null;
  assigneeId?: string;
}

interface UpdateStatusInput {
  status: TaskStatus;
}

/** Task dates are day-level: store them as local midnight, like daily reports. */
function toLocalMidnight(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  async findAll(currentUser: CurrentUser, filters: TaskFilters = {}) {
    const where: any = {};

    // Organizational scope
    if (currentUser.role === Role.SUB_ADMIN) {
      const teamMembers = await this.prisma.employeeProfile.findMany({
        where: {
          OR: [
            { subAdminId: currentUser.id },
            { reportingManagerId: currentUser.id },
          ],
        },
        select: { userId: true },
      });
      const allowedIds = new Set<string>([
        currentUser.id,
        ...teamMembers.map((p) => p.userId),
      ]);

      if (filters.assigneeIds && filters.assigneeIds.length > 0) {
        const scoped = filters.assigneeIds.filter((id) => allowedIds.has(id));
        where.assigneeId = { in: scoped };
      } else if (filters.assigneeId) {
        where.assigneeId = allowedIds.has(filters.assigneeId)
          ? filters.assigneeId
          : { in: [] };
      } else {
        where.assigneeId = { in: [...allowedIds] };
      }
    } else if (currentUser.role === Role.EMPLOYEE) {
      where.assigneeId = currentUser.id;
    }
    // Admin sees all (no restriction)

    if (filters.status) where.status = filters.status;
    if (filters.priority) where.priority = filters.priority;
    if (filters.assigneeId && currentUser.role !== Role.SUB_ADMIN)
      where.assigneeId = filters.assigneeId;
    if (filters.createdById) where.createdById = filters.createdById;

    const [tasks, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        include: {
          assignee: { select: { id: true, email: true, role: true } },
          createdBy: { select: { id: true, email: true, role: true } },
          blockers: { where: { resolvedDate: null }, take: 1 },
        },
        orderBy: { updatedAt: "desc" },
        skip: ((filters.page ?? 1) - 1) * (filters.limit ?? 20),
        take: filters.limit ?? 20,
      }),
      this.prisma.task.count({ where }),
    ]);

    return {
      tasks,
      total,
      page: filters.page ?? 1,
      limit: filters.limit ?? 20,
    };
  }

  async findOne(id: string, currentUser: CurrentUser) {
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: {
        assignee: { select: { id: true, email: true, role: true } },
        createdBy: { select: { id: true, email: true, role: true } },
        blockers: { orderBy: { blockedDate: "desc" }, take: 1 },
        attachments: {
          orderBy: { uploadedAt: "desc" },
          include: { uploadedBy: { select: { id: true, email: true } } },
        },
        comments: {
          orderBy: { createdAt: "desc" },
          take: 20,
          include: { author: { select: { id: true, email: true, role: true } } },
        },
        activities: {
          orderBy: { createdAt: "desc" },
          take: 50,
          include: { actor: { select: { id: true, email: true, role: true } } },
        },
      },
    });

    if (!task) {
      throw new NotFoundException("Task not found");
    }

    await this.checkTaskAccess(currentUser, task);

    return task;
  }

  private fallbackCounter = 0;

  private async nextTaskIdentifier(): Promise<string> {
    const latest = await this.prisma.task.findFirst?.({
      where: { taskIdentifier: { startsWith: "TASK-" } },
      orderBy: { taskIdentifier: "desc" },
      select: { taskIdentifier: true },
    });
    const match = /^TASK-(\d+)$/.exec(latest?.taskIdentifier ?? "");
    const dbNum = match ? Number(match[1]) : 0;
    const nextNum = Math.max(dbNum, this.fallbackCounter) + 1;
    this.fallbackCounter = nextNum;
    return `TASK-${String(nextNum).padStart(4, "0")}`;
  }

  async create(data: CreateTaskInput, currentUser: CurrentUser) {
    await this.validateAssignee(data.assigneeId, currentUser);

    const created = await this.prisma.task.create({
      data: {
        taskIdentifier: await this.nextTaskIdentifier(),
        title: data.title,
        description: data.description,
        status: data.status ?? TaskStatus.TODO,
        priority: data.priority ?? TaskPriority.MEDIUM,
        dueDate: toLocalMidnight(data.dueDate),
        assigneeId: data.assigneeId,
        createdById: currentUser.id,
      },
      include: {
        assignee: { select: { id: true, email: true, role: true } },
        createdBy: { select: { id: true, email: true, role: true } },
      },
    });

    await this.notifyTaskAssigned(created, currentUser);

    return created;
  }

  async createExtended(data: CreateExtendedTaskInput, currentUser: CurrentUser) {
    await this.validateAssignee(data.assigneeId, currentUser);

    const created = await this.prisma.task.create({
      data: {
        taskIdentifier: await this.nextTaskIdentifier(),
        title: data.title,
        description: data.description,
        status: data.status ?? TaskStatus.TODO,
        priority: data.priority ?? TaskPriority.MEDIUM,
        startDate: toLocalMidnight(data.startDate),
        dueDate: toLocalMidnight(data.dueDate),
        estimatedEffort: data.estimatedEffort || null,
        assigneeId: data.assigneeId,
        createdById: currentUser.id,
      },
      include: {
        assignee: { select: { id: true, email: true, role: true } },
        createdBy: { select: { id: true, email: true, role: true } },
      },
    });

    await this.notifyTaskAssigned(created, currentUser);

    return created;
  }

  async update(id: string, data: UpdateTaskInput, currentUser: CurrentUser) {
    const task = await this.prisma.task.findUnique({ where: { id } });

    if (!task) {
      throw new NotFoundException("Task not found");
    }

    await this.checkTaskAccess(currentUser, task);

    // Employee can only update certain fields (status) on their own tasks
    if (currentUser.role === Role.EMPLOYEE) {
      const allowedFields = ["status"];
      const providedFields = Object.keys(data);
      const disallowed = providedFields.filter((f) => !allowedFields.includes(f));
      if (disallowed.length > 0) {
        throw new ForbiddenException(
          `Employees can only update: ${allowedFields.join(", ")}`,
        );
      }
    }

    const assigneeChanged =
      data.assigneeId !== undefined && data.assigneeId !== task.assigneeId;

    if (assigneeChanged) {
      await this.validateAssignee(data.assigneeId!, currentUser);
    }

    const sameDay = (a?: Date | string | null, b?: Date | string | null) => {
      const day = (value?: Date | string | null) => {
        if (!value) return null;
        const date = new Date(value);
        return new Date(
          date.getFullYear(),
          date.getMonth(),
          date.getDate(),
        ).getTime();
      };
      return day(a) === day(b);
    };

    const dueDateChanged =
      data.dueDate !== undefined && !sameDay(data.dueDate, task.dueDate);

    const updated = await this.prisma.task.update({
      where: { id },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.priority !== undefined && { priority: data.priority }),
        ...(data.assigneeId !== undefined && { assigneeId: data.assigneeId }),
        ...(data.startDate !== undefined && {
          startDate: toLocalMidnight(data.startDate),
        }),
        ...(data.dueDate !== undefined && {
          dueDate: toLocalMidnight(data.dueDate),
        }),
        ...(data.status !== undefined && data.status === TaskStatus.COMPLETED
          ? { completedAt: new Date() }
          : {}),
        ...(data.status !== undefined && data.status !== TaskStatus.COMPLETED
          ? { completedAt: null }
          : {}),
      },
      include: {
        assignee: { select: { id: true, email: true, role: true } },
        createdBy: { select: { id: true, email: true, role: true } },
      },
    });

    if (assigneeChanged) {
      await this.notifyTaskReassigned(updated, task.assigneeId, currentUser);
    }

    if (dueDateChanged) {
      await this.notifyTaskDeadlineChanged(updated, currentUser);
    }

    if (
      data.status === TaskStatus.COMPLETED &&
      task.status !== TaskStatus.COMPLETED
    ) {
      await this.notifyTaskCompleted(updated, currentUser);
    }

    return updated;
  }

  async updateStatus(id: string, status: TaskStatus, currentUser: CurrentUser) {
    if (status === TaskStatus.BLOCKED) {
      throw new BadRequestException(
        "Blocking a task requires a reason and blockedByPerson via /tasks/:id/block",
      );
    }

    const task = await this.prisma.task.findUnique({ where: { id } });

    if (!task) {
      throw new NotFoundException("Task not found");
    }

    await this.checkTaskAccess(currentUser, task);

    // Employee can only change status on their own tasks (already enforced by checkTaskAccess)
    if (currentUser.role === Role.EMPLOYEE && task.assigneeId !== currentUser.id) {
      throw new ForbiddenException("You can only update your own tasks");
    }

    const updateData: any = { status };

    // Set completedAt when completing, clear when moving away
    if (status === TaskStatus.COMPLETED) {
      updateData.completedAt = new Date();
    } else if (task.status === TaskStatus.COMPLETED) {
      updateData.completedAt = null;
    }

    const [updatedTask] = await this.prisma.$transaction([
      this.prisma.task.update({
        where: { id },
        data: updateData,
        include: {
          assignee: { select: { id: true, email: true, role: true } },
          createdBy: { select: { id: true, email: true, role: true } },
        },
      }),
      this.prisma.taskActivity.create({
        data: {
          taskId: id,
          action: "STATUS_CHANGED",
          actorId: currentUser.id,
          metadata: {
            previousStatus: task.status,
            newStatus: status,
          },
        },
      }),
    ]);

    if (status === TaskStatus.COMPLETED && task.status !== TaskStatus.COMPLETED) {
      await this.notifyTaskCompleted(updatedTask, currentUser);
    }

    return updatedTask;
  }

  async remove(id: string, currentUser: CurrentUser) {
    const task = await this.prisma.task.findUnique({ where: { id } });

    if (!task) {
      throw new NotFoundException("Task not found");
    }

    // Only Admin or the task creator can delete
    if (
      currentUser.role !== Role.ADMIN &&
      task.createdById !== currentUser.id
    ) {
      throw new ForbiddenException("You cannot delete this task");
    }

    // TaskBlocker does not have onDelete: Cascade in schema; clean up blockers first.
    if (this.prisma.taskBlocker?.deleteMany) {
      await this.prisma.taskBlocker.deleteMany({ where: { taskId: id } });
    }
    return this.prisma.task.delete({ where: { id } });
  }

  async getActivities(taskId: string, currentUser: CurrentUser) {
    await assertTaskAccess(this.prisma, taskId, currentUser);
    return this.prisma.taskActivity.findMany({
      where: { taskId },
      orderBy: { createdAt: "desc" },
      include: {
        actor: { select: { id: true, email: true, role: true } },
      },
    });
  }

  private async validateAssignee(
    assigneeId: string,
    currentUser: CurrentUser,
  ) {
    const assignee = await this.prisma.user.findUnique({
      where: { id: assigneeId },
      include: { employeeProfile: true },
    });

    if (!assignee || !assignee.isActive) {
      throw new NotFoundException("Assignee not found or inactive");
    }

    if (currentUser.role === Role.SUB_ADMIN) {
      const isTeamMember =
        assignee.employeeProfile?.subAdminId === currentUser.id ||
        assignee.employeeProfile?.reportingManagerId === currentUser.id;
      if (!isTeamMember) {
        throw new ForbiddenException("Assignee is not in your team");
      }
    } else if (
      currentUser.role === Role.EMPLOYEE &&
      assigneeId !== currentUser.id
    ) {
      throw new ForbiddenException(
        "Employees can only create tasks for themselves",
      );
    }
  }

  private async notifyTaskAssigned(task: any, actor: CurrentUser) {
    if (task.assigneeId && task.assigneeId !== actor.id) {
      await this.notificationService.createNotification({
        userId: task.assigneeId,
        type: "TASK_ASSIGNED",
        category: NotificationCategory.TASK,
        title: "New task assigned",
        content: `Task "${task.title}" (${task.taskIdentifier}) was assigned to you.`,
        link: `/tasks/${task.id}`,
      });
    }

    // When an Admin assigns work, the assignee's Sub-Admin should know.
    if (actor.role === Role.ADMIN) {
      const managers =
        await this.notificationService.getManagerIdsForEmployee(
          task.assigneeId,
        );
      const recipients = managers.filter(
        (id) => id !== actor.id && id !== task.assigneeId,
      );
      if (recipients.length > 0) {
        await this.notificationService.notifyUsers(recipients, {
          type: "TASK_ASSIGNED",
          category: NotificationCategory.TASK,
          title: "Task assigned to your team",
          content: `Task "${task.title}" (${task.taskIdentifier}) was assigned to ${
            task.assignee?.email ?? "an employee"
          }.`,
          link: `/tasks/${task.id}`,
        });
      }
    }
  }

  private async notifyTaskReassigned(
    task: any,
    previousAssigneeId: string,
    actor: CurrentUser,
  ) {
    // The previous assignee can no longer open the task, so point them at
    // their task list instead of a page that would return 403.
    if (previousAssigneeId && previousAssigneeId !== actor.id) {
      await this.notificationService.createNotification({
        userId: previousAssigneeId,
        type: "TASK_REASSIGNED",
        category: NotificationCategory.TASK,
        title: "Task reassigned",
        content: `Task "${task.title}" (${task.taskIdentifier}) is no longer assigned to you.`,
        link: "/tasks",
      });
    }

    if (task.assigneeId && task.assigneeId !== actor.id) {
      await this.notificationService.createNotification({
        userId: task.assigneeId,
        type: "TASK_REASSIGNED",
        category: NotificationCategory.TASK,
        title: "Task reassigned to you",
        content: `Task "${task.title}" (${task.taskIdentifier}) was assigned to you.`,
        link: `/tasks/${task.id}`,
      });
    }
  }

  private async notifyTaskDeadlineChanged(task: any, actor: CurrentUser) {
    if (!task.assigneeId || task.assigneeId === actor.id) return;

    await this.notificationService.createNotification({
      userId: task.assigneeId,
      type: "TASK_DEADLINE_CHANGED",
      category: NotificationCategory.TASK,
      title: "Task deadline updated",
      content: `Task "${task.title}" (${task.taskIdentifier}) is now due ${
        task.dueDate ? new Date(task.dueDate).toLocaleDateString() : "at a new date"
      }.`,
      link: `/tasks/${task.id}`,
    });
  }

  private async notifyTaskCompleted(task: any, actor: CurrentUser) {
    const recipients = new Set<string>();
    if (task.createdById) recipients.add(task.createdById);
    if (task.assigneeId) recipients.add(task.assigneeId);
    const [managers, admins] = await Promise.all([
      this.notificationService.getManagerIdsForEmployee(task.assigneeId),
      this.notificationService.getAdminIds?.() ?? Promise.resolve([]),
    ]);
    for (const id of managers) recipients.add(id);
    for (const id of admins) recipients.add(id);
    recipients.delete(actor.id);
    if (recipients.size === 0) return;

    const actorLabel = task.assignee?.email ?? actor.email;
    await this.notificationService.notifyUsers([...recipients], {
      type: "TASK_COMPLETED",
      category: NotificationCategory.TASK,
      title: "Task completed",
      content: `${actorLabel} completed task "${task.title}" (${task.taskIdentifier}).`,
      link: `/tasks/${task.id}`,
    });
  }

  private async checkTaskAccess(currentUser: CurrentUser, task: any) {
    await assertTaskAccess(this.prisma, task, currentUser);
  }
}
