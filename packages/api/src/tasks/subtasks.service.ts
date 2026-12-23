import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import {
  DifficultyGrade,
  NotificationCategory,
  Role,
  TaskPriority,
  TaskStatus,
  WorkloadLevel, toCalendarDate } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "../notifications/notification.service";
import { WorkloadService } from "../workload/workload.service";
import { assertTaskAccess } from "./task-access.helper";
import { getSubAdminTeamIds } from "../projects/project-access.helper";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

function stripRestrictedFields<T extends Record<string, any>>(
  subtask: T,
  role: Role,
): T {
  if (role !== Role.EMPLOYEE) return subtask;
  const {
    difficultyGrade: _dg,
    workloadOverrideAcknowledged: _woa,
    workloadOverrideReason: _wor,
    ...safe
  } = subtask;
  return safe as T;
}

@Injectable()
export class SubtasksService {
  private fallbackCounter = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
    @Optional() private readonly workloadService?: WorkloadService,
  ) {}

  private async nextSubtaskIdentifier(): Promise<string> {
    const latest = await this.prisma.subtask.findFirst({
      where: { subtaskIdentifier: { startsWith: "SUB-" } },
      // Newest row, not highest string: "9999" sorts above "10000"
      orderBy: { createdAt: "desc" },
      select: { subtaskIdentifier: true },
    });
    const match = /^SUB-(\d+)$/.exec(latest?.subtaskIdentifier ?? "");
    const dbNum = match ? Number(match[1]) : 0;
    const nextNum = Math.max(dbNum, this.fallbackCounter) + 1;
    this.fallbackCounter = nextNum;
    return `SUB-${String(nextNum).padStart(4, "0")}`;
  }

  private async validateAssignee(assigneeId: string, currentUser: CurrentUser) {
    const assignee = await this.prisma.user.findUnique({
      where: { id: assigneeId },
      select: { id: true, isActive: true, email: true },
    });
    if (!assignee || !assignee.isActive) {
      throw new NotFoundException("Assignee not found or inactive");
    }
    if (currentUser.role === Role.SUB_ADMIN) {
      const teamIds = await getSubAdminTeamIds(this.prisma, currentUser.id);
      if (!teamIds.has(assigneeId)) {
        throw new ForbiddenException("Assignee is not in your team");
      }
    }
    return assignee;
  }

  private async checkWorkloadBeforeAssign(
    assigneeId: string,
    currentUser: CurrentUser,
    options: {
      difficultyGrade?: DifficultyGrade | null;
      weightShare?: number;
      excludeSubtaskId?: string;
      acknowledgeWorkloadWarning?: boolean;
    },
  ) {
    if (!this.workloadService || currentUser.role === Role.EMPLOYEE) return null;
    const assessment = await this.workloadService.assessAssignment(
      assigneeId,
      currentUser,
      {
        difficultyGrade: options.difficultyGrade,
        weightShare: options.weightShare,
        excludeSubtaskId: options.excludeSubtaskId,
      },
    );
    if (
      assessment.projectedLevel === WorkloadLevel.OVERLOADED &&
      !options.acknowledgeWorkloadWarning
    ) {
      throw new ConflictException({
        code: "WORKLOAD_WARNING",
        message:
          assessment.warningMessage ??
          "Employee workload exceeds the overload threshold",
        assessment,
      });
    }
    return assessment;
  }

  async findByTask(taskId: string, currentUser: CurrentUser) {
    await assertTaskAccess(this.prisma, taskId, currentUser);

    const subtasks = await this.prisma.subtask.findMany({
      where: { taskId },
      include: {
        assignee: { select: { id: true, email: true, role: true } },
        createdBy: { select: { id: true, email: true, role: true } },
        _count: { select: { comments: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    return subtasks.map((s) => stripRestrictedFields(s, currentUser.role));
  }

  async create(
    taskId: string,
    data: {
      title: string;
      description?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      difficultyGrade?: DifficultyGrade | null;
      startDate?: string | null;
      dueDate?: string | null;
      assigneeId: string;
      acknowledgeWorkloadWarning?: boolean;
      workloadOverrideReason?: string;
    },
    currentUser: CurrentUser,
  ) {
    if (currentUser.role === Role.EMPLOYEE) {
      throw new ForbiddenException("Only Admin or Sub-Admin can create subtasks");
    }

    const parentTask = await assertTaskAccess(this.prisma, taskId, currentUser);
    if ((parentTask as any).status === TaskStatus.COMPLETED) {
      throw new BadRequestException("Reopen the task before adding subtasks");
    }
    await this.validateAssignee(data.assigneeId, currentUser);

    const effectiveGrade =
      (data.difficultyGrade as DifficultyGrade | undefined) ?? null;

    // An ungraded subtask counts as its share of the task's grade.
    const inherited = effectiveGrade
      ? null
      : ((parentTask as any).difficultyGrade as DifficultyGrade | null);
    await this.checkWorkloadBeforeAssign(data.assigneeId, currentUser, {
      difficultyGrade: effectiveGrade ?? inherited,
      weightShare: inherited
        ? (await this.prisma.subtask.count({ where: { taskId } })) + 1
        : 1,
      acknowledgeWorkloadWarning: data.acknowledgeWorkloadWarning,
    });

    const created = await this.prisma.subtask.create({
      data: {
        subtaskIdentifier: await this.nextSubtaskIdentifier(),
        taskId,
        title: data.title.trim(),
        description: data.description?.trim() || null,
        status: data.status ?? TaskStatus.TODO,
        priority: data.priority ?? TaskPriority.MEDIUM,
        difficultyGrade: effectiveGrade,
        workloadOverrideAcknowledged: Boolean(data.acknowledgeWorkloadWarning),
        workloadOverrideReason: data.workloadOverrideReason?.trim() || null,
        startDate: toCalendarDate(data.startDate),
        dueDate: toCalendarDate(data.dueDate),
        completedAt:
          data.status === TaskStatus.COMPLETED ? new Date() : null,
        assigneeId: data.assigneeId,
        createdById: currentUser.id,
      },
      include: {
        assignee: { select: { id: true, email: true, role: true } },
        createdBy: { select: { id: true, email: true, role: true } },
      },
    });

    await this.prisma.subtaskActivity.create({
      data: {
        subtaskId: created.id,
        action: "SUBTASK_CREATED",
        actorId: currentUser.id,
        metadata: {
          assigneeId: data.assigneeId,
          ...(data.acknowledgeWorkloadWarning
            ? { workloadOverrideAcknowledged: true }
            : {}),
        },
      },
    });

    await this.prisma.taskActivity.create({
      data: {
        taskId,
        action: "SUBTASK_ADDED",
        actorId: currentUser.id,
        metadata: {
          subtaskId: created.id,
          subtaskIdentifier: created.subtaskIdentifier,
          title: created.title,
        },
      },
    });

    if (created.assigneeId !== currentUser.id) {
      await this.notificationService.createNotification({
        userId: created.assigneeId,
        type: "SUBTASK_ASSIGNED",
        category: NotificationCategory.TASK,
        title: "New subtask assigned",
        content: `Subtask "${created.title}" (${created.subtaskIdentifier}) under "${(parentTask as any).title ?? "Task"}" was assigned to you.`,
        link: `/tasks/${taskId}`,
      });
    }

    return stripRestrictedFields(created, currentUser.role);
  }

  async update(
    id: string,
    data: {
      title?: string;
      description?: string | null;
      status?: TaskStatus;
      priority?: TaskPriority;
      difficultyGrade?: DifficultyGrade | null;
      startDate?: string | null;
      dueDate?: string | null;
      assigneeId?: string;
      acknowledgeWorkloadWarning?: boolean;
      workloadOverrideReason?: string;
    },
    currentUser: CurrentUser,
  ) {
    const existing = await this.prisma.subtask.findUnique({
      where: { id },
      include: {
        task: { select: { id: true, title: true, assigneeId: true, createdById: true, status: true } },
        assignee: { select: { id: true, email: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException("Subtask not found");
    }

    await assertTaskAccess(this.prisma, existing.taskId, currentUser);

    if (
      existing.task?.status === TaskStatus.COMPLETED &&
      data.status !== undefined &&
      data.status !== TaskStatus.COMPLETED
    ) {
      throw new BadRequestException("Reopen the task before reopening its subtasks");
    }

    if (currentUser.role === Role.EMPLOYEE) {
      if (existing.assigneeId !== currentUser.id) {
        throw new ForbiddenException("You can only update your own assigned subtasks");
      }
      const allowed = ["status"];
      const disallowed = Object.keys(data).filter(
        (k) => (data as any)[k] !== undefined && !allowed.includes(k),
      );
      if (disallowed.length > 0) {
        throw new ForbiddenException("Employees can only update subtask status");
      }
    }

    const assigneeChanged =
      data.assigneeId !== undefined && data.assigneeId !== existing.assigneeId;

    if (assigneeChanged) {
      await this.validateAssignee(data.assigneeId!, currentUser);
      await this.checkWorkloadBeforeAssign(data.assigneeId!, currentUser, {
        difficultyGrade:
          (data.difficultyGrade !== undefined
            ? data.difficultyGrade
            : existing.difficultyGrade) as DifficultyGrade | null,
        excludeSubtaskId: id,
        acknowledgeWorkloadWarning: data.acknowledgeWorkloadWarning,
      });
    }

    const nextStatus = data.status ?? existing.status;

    const updated = await this.prisma.subtask.update({
      where: { id },
      data: {
        ...(data.title !== undefined && { title: data.title.trim() }),
        ...(data.description !== undefined && {
          description: data.description?.trim() || null,
        }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.priority !== undefined && { priority: data.priority }),
        ...(data.difficultyGrade !== undefined && {
          difficultyGrade: data.difficultyGrade,
        }),
        ...(data.assigneeId !== undefined && { assigneeId: data.assigneeId }),
        ...(data.startDate !== undefined && {
          startDate: toCalendarDate(data.startDate),
        }),
        ...(data.dueDate !== undefined && {
          dueDate: toCalendarDate(data.dueDate),
        }),
        ...(data.acknowledgeWorkloadWarning
          ? {
              workloadOverrideAcknowledged: true,
              workloadOverrideReason: data.workloadOverrideReason?.trim() || null,
            }
          : {}),
        ...(data.status === TaskStatus.COMPLETED && !existing.completedAt
          ? { completedAt: new Date() }
          : data.status && data.status !== TaskStatus.COMPLETED
            ? { completedAt: null }
            : {}),
      },
      include: {
        assignee: { select: { id: true, email: true, role: true } },
        createdBy: { select: { id: true, email: true, role: true } },
      },
    });

    if (data.status && data.status !== existing.status) {
      await this.prisma.subtaskActivity.create({
        data: {
          subtaskId: id,
          action: "STATUS_CHANGED",
          actorId: currentUser.id,
          metadata: { previousStatus: existing.status, newStatus: nextStatus },
        },
      });
    }

    if (assigneeChanged) {
      await this.prisma.subtaskActivity.create({
        data: {
          subtaskId: id,
          action: "SUBTASK_REASSIGNED",
          actorId: currentUser.id,
          metadata: {
            previousAssigneeId: existing.assigneeId,
            newAssigneeId: data.assigneeId,
          },
        },
      });
      if (existing.assigneeId !== currentUser.id) {
        await this.notificationService.createNotification({
          userId: existing.assigneeId,
          type: "SUBTASK_REASSIGNED",
          category: NotificationCategory.TASK,
          title: "Subtask reassigned",
          content: `Subtask "${updated.title}" (${updated.subtaskIdentifier}) is no longer assigned to you.`,
          link: `/tasks/${existing.taskId}`,
        });
      }
      if (updated.assigneeId !== currentUser.id) {
        await this.notificationService.createNotification({
          userId: updated.assigneeId,
          type: "SUBTASK_REASSIGNED",
          category: NotificationCategory.TASK,
          title: "Subtask assigned to you",
          content: `Subtask "${updated.title}" (${updated.subtaskIdentifier}) was assigned to you.`,
          link: `/tasks/${existing.taskId}`,
        });
      }
    }

    if (
      data.status === TaskStatus.COMPLETED &&
      existing.status !== TaskStatus.COMPLETED
    ) {
      const recipients = new Set<string>();
      if (existing.createdById) recipients.add(existing.createdById);
      const [managers, admins] = await Promise.all([
        this.notificationService.getManagerIdsForEmployee(updated.assigneeId),
        this.notificationService.getAdminIds(),
      ]);
      managers.forEach((m) => recipients.add(m));
      admins.forEach((a) => recipients.add(a));
      recipients.delete(currentUser.id);

      if (recipients.size > 0) {
        await this.notificationService.notifyUsers([...recipients], {
          type: "SUBTASK_COMPLETED",
          category: NotificationCategory.TASK,
          title: "Subtask completed",
          content: `${currentUser.email} completed subtask "${updated.title}" (${updated.subtaskIdentifier}).`,
          link: `/tasks/${existing.taskId}`,
        });
      }
    }

    return stripRestrictedFields(updated, currentUser.role);
  }

  async addComment(subtaskId: string, content: string, currentUser: CurrentUser) {
    if (!content?.trim()) {
      throw new BadRequestException("Comment content is required");
    }
    const subtask = await this.prisma.subtask.findUnique({
      where: { id: subtaskId },
      select: { id: true, taskId: true },
    });
    if (!subtask) {
      throw new NotFoundException("Subtask not found");
    }
    await assertTaskAccess(this.prisma, subtask.taskId, currentUser);

    return this.prisma.subtaskComment.create({
      data: {
        subtaskId,
        authorId: currentUser.id,
        content: content.trim(),
      },
      include: {
        author: { select: { id: true, email: true, role: true } },
      },
    });
  }

  async getComments(subtaskId: string, currentUser: CurrentUser) {
    const subtask = await this.prisma.subtask.findUnique({
      where: { id: subtaskId },
      select: { id: true, taskId: true },
    });
    if (!subtask) {
      throw new NotFoundException("Subtask not found");
    }
    await assertTaskAccess(this.prisma, subtask.taskId, currentUser);

    return this.prisma.subtaskComment.findMany({
      where: { subtaskId },
      orderBy: { createdAt: "desc" },
      include: {
        author: { select: { id: true, email: true, role: true } },
      },
    });
  }

  async remove(id: string, currentUser: CurrentUser) {
    if (currentUser.role === Role.EMPLOYEE) {
      throw new ForbiddenException("Employees cannot delete subtasks");
    }
    const existing = await this.prisma.subtask.findUnique({
      where: { id },
      select: { id: true, taskId: true, createdById: true },
    });
    if (!existing) {
      throw new NotFoundException("Subtask not found");
    }
    await assertTaskAccess(this.prisma, existing.taskId, currentUser);

    if (
      currentUser.role !== Role.ADMIN &&
      existing.createdById !== currentUser.id
    ) {
      throw new ForbiddenException("Only Admin or the creator can delete this subtask");
    }

    return this.prisma.subtask.delete({ where: { id } });
  }
}
