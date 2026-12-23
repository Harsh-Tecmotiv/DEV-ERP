import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  NotificationCategory,
  ProjectStatus,
  Role,
  TaskPriority,
  TaskStatus,
} from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "../notifications/notification.service";
import {
  assertProjectAccess,
  assertProjectManageAccess,
  getSubAdminTeamIds,
} from "./project-access.helper";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

interface ProjectFilters {
  status?: ProjectStatus;
  priority?: TaskPriority;
  search?: string;
  page?: number;
  limit?: number;
}

interface CreateProjectInput {
  name: string;
  description?: string;
  status?: ProjectStatus;
  priority?: TaskPriority;
  startDate?: string | null;
  dueDate?: string | null;
  ownerId?: string;
  memberIds?: string[];
}

interface UpdateProjectInput {
  name?: string;
  description?: string | null;
  status?: ProjectStatus;
  priority?: TaskPriority;
  startDate?: string | null;
  dueDate?: string | null;
  ownerId?: string;
}

function toLocalMidnight(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

@Injectable()
export class ProjectsService {
  private fallbackCounter = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  private async nextProjectIdentifier(): Promise<string> {
    const latest = await this.prisma.project.findFirst({
      where: { projectIdentifier: { startsWith: "PRJ-" } },
      // Newest row, not highest string: "9999" sorts above "10000"
      orderBy: { createdAt: "desc" },
      select: { projectIdentifier: true },
    });
    const match = /^PRJ-(\d+)$/.exec(latest?.projectIdentifier ?? "");
    const dbNum = match ? Number(match[1]) : 0;
    const nextNum = Math.max(dbNum, this.fallbackCounter) + 1;
    this.fallbackCounter = nextNum;
    return `PRJ-${String(nextNum).padStart(4, "0")}`;
  }

  private async validateScopeUsers(
    userIds: string[],
    currentUser: CurrentUser,
  ): Promise<string[]> {
    const unique = [...new Set(userIds.filter(Boolean))];
    if (unique.length === 0) return [];

    const users = await this.prisma.user.findMany({
      where: { id: { in: unique }, isActive: true },
      select: { id: true, role: true },
    });

    if (users.length !== unique.length) {
      throw new BadRequestException("One or more selected users do not exist or are inactive");
    }

    if (currentUser.role === Role.SUB_ADMIN) {
      const teamIds = await getSubAdminTeamIds(this.prisma, currentUser.id);
      const unauthorized = unique.filter((id) => !teamIds.has(id));
      if (unauthorized.length > 0) {
        throw new ForbiddenException(
          "Sub-Admins can only add themselves or their assigned team members to a project",
        );
      }
    }

    return unique;
  }

  async findAll(currentUser: CurrentUser, filters: ProjectFilters = {}) {
    const where: any = {};

    if (currentUser.role === Role.SUB_ADMIN) {
      const teamIds = [...(await getSubAdminTeamIds(this.prisma, currentUser.id))];
      where.OR = [
        { ownerId: { in: teamIds } },
        { createdById: currentUser.id },
        { members: { some: { userId: { in: teamIds } } } },
      ];
    } else if (currentUser.role === Role.EMPLOYEE) {
      where.OR = [
        { members: { some: { userId: currentUser.id } } },
        { tasks: { some: { assigneeId: currentUser.id } } },
        { tasks: { some: { subtasks: { some: { assigneeId: currentUser.id } } } } },
      ];
    }

    if (filters.status) {
      where.status = filters.status;
    } else {
      where.status = { not: ProjectStatus.ARCHIVED };
    }

    if (filters.priority) {
      where.priority = filters.priority;
    }

    if (filters.search?.trim()) {
      const q = filters.search.trim();
      where.AND = [
        ...(where.AND ?? []),
        {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { projectIdentifier: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
          ],
        },
      ];
    }

    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;

    const [projects, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        include: {
          owner: { select: { id: true, email: true, role: true } },
          createdBy: { select: { id: true, email: true, role: true } },
          _count: { select: { members: true, tasks: true } },
          tasks: {
            select: { id: true, status: true },
          },
        },
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.project.count({ where }),
    ]);

    const items = projects.map(({ tasks, ...project }) => {
      const totalTasks = tasks.length;
      const completedTasks = tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
      const blockedTasks = tasks.filter((t) => t.status === TaskStatus.BLOCKED).length;
      const activeTasks = totalTasks - completedTasks;
      const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

      return {
        ...project,
        stats: {
          totalTasks,
          completedTasks,
          blockedTasks,
          activeTasks,
          progress,
        },
      };
    });

    return { projects: items, total, page, limit };
  }

  async findOne(id: string, currentUser: CurrentUser) {
    const access = await assertProjectAccess(this.prisma, id, currentUser);

    const isEmployee = currentUser.role === Role.EMPLOYEE;

    // In a shared project a Sub-Admin sees only their team's tasks, unless they run it
    const teamIds =
      currentUser.role === Role.SUB_ADMIN &&
      access.ownerId !== currentUser.id &&
      access.createdById !== currentUser.id
        ? [...(await getSubAdminTeamIds(this.prisma, currentUser.id))]
        : null;

    const project = await this.prisma.project.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, email: true, role: true } },
        createdBy: { select: { id: true, email: true, role: true } },
        members: {
          include: {
            user: { select: { id: true, email: true, role: true, isActive: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        tasks: {
          where: isEmployee
            ? {
                OR: [
                  { assigneeId: currentUser.id },
                  { subtasks: { some: { assigneeId: currentUser.id } } },
                ],
              }
            : teamIds
              ? {
                  OR: [
                    { assigneeId: { in: teamIds } },
                    { subtasks: { some: { assigneeId: { in: teamIds } } } },
                  ],
                }
              : undefined,
          select: {
            id: true,
            taskIdentifier: true,
            title: true,
            description: true,
            status: true,
            priority: true,
            startDate: true,
            dueDate: true,
            completedAt: true,
            createdAt: true,
            updatedAt: true,
            assigneeId: true,
            createdById: true,
            // Never expose difficultyGrade or workload overrides to Employees
            difficultyGrade: !isEmployee,
            assignee: { select: { id: true, email: true, role: true } },
            subtasks: {
              select: { id: true, status: true, assigneeId: true },
            },
          },
          orderBy: { updatedAt: "desc" },
        },
      },
    });

    if (!project) {
      throw new NotFoundException("Project not found");
    }

    const totalTasks = project.tasks.length;
    const completedTasks = project.tasks.filter((t) => t.status === TaskStatus.COMPLETED).length;
    const blockedTasks = project.tasks.filter((t) => t.status === TaskStatus.BLOCKED).length;
    const progress = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    return {
      ...project,
      stats: {
        totalTasks,
        completedTasks,
        blockedTasks,
        activeTasks: totalTasks - completedTasks,
        progress,
      },
    };
  }

  async create(data: CreateProjectInput, currentUser: CurrentUser) {
    if (currentUser.role === Role.EMPLOYEE) {
      throw new ForbiddenException("Employees cannot create projects");
    }

    const ownerId = data.ownerId ?? currentUser.id;
    if (currentUser.role === Role.SUB_ADMIN && ownerId !== currentUser.id) {
      throw new ForbiddenException("Sub-Admins can only create projects owned by themselves");
    }

    await this.validateScopeUsers([ownerId], currentUser);
    const memberIds = await this.validateScopeUsers(data.memberIds ?? [], currentUser);

    const uniqueMembers = new Set<string>([ownerId, currentUser.id, ...memberIds]);

    const created = await this.prisma.project.create({
      data: {
        projectIdentifier: await this.nextProjectIdentifier(),
        name: data.name.trim(),
        description: data.description?.trim() || null,
        status: data.status ?? ProjectStatus.ACTIVE,
        priority: data.priority ?? TaskPriority.MEDIUM,
        startDate: toLocalMidnight(data.startDate),
        dueDate: toLocalMidnight(data.dueDate),
        ownerId,
        createdById: currentUser.id,
        members: {
          create: [...uniqueMembers].map((userId) => ({
            userId,
            role: userId === ownerId ? "OWNER" : "MEMBER",
            addedById: currentUser.id,
          })),
        },
      },
      include: {
        owner: { select: { id: true, email: true, role: true } },
        createdBy: { select: { id: true, email: true, role: true } },
        members: {
          include: { user: { select: { id: true, email: true, role: true } } },
        },
      },
    });

    const recipients = [...uniqueMembers].filter((id) => id !== currentUser.id);
    if (recipients.length > 0) {
      await this.notificationService.notifyUsers(recipients, {
        type: "PROJECT_MEMBER_ADDED",
        category: NotificationCategory.PROJECT,
        title: "Added to project",
        content: `You were added to project "${created.name}" (${created.projectIdentifier}).`,
        link: `/projects/${created.id}`,
      });
    }

    return created;
  }

  async update(id: string, data: UpdateProjectInput, currentUser: CurrentUser) {
    const existing = await assertProjectManageAccess(this.prisma, id, currentUser);

    if (data.ownerId && data.ownerId !== existing.ownerId) {
      if (currentUser.role !== Role.ADMIN) {
        throw new ForbiddenException("Only Admins can reassign project ownership");
      }
      await this.validateScopeUsers([data.ownerId], currentUser);
    }

    const nextStatus = data.status ?? existing.status;
    const statusChanged = data.status && data.status !== existing.status;

    const updated = await this.prisma.project.update({
      where: { id },
      data: {
        name: data.name !== undefined ? data.name.trim() : undefined,
        description:
          data.description !== undefined ? data.description?.trim() || null : undefined,
        status: data.status,
        priority: data.priority,
        startDate: data.startDate !== undefined ? toLocalMidnight(data.startDate) : undefined,
        dueDate: data.dueDate !== undefined ? toLocalMidnight(data.dueDate) : undefined,
        ownerId: data.ownerId,
        completedAt:
          nextStatus === ProjectStatus.COMPLETED && !existing.completedAt
            ? new Date()
            : nextStatus !== ProjectStatus.COMPLETED && data.status
              ? null
              : undefined,
        archivedAt:
          nextStatus === ProjectStatus.ARCHIVED && !existing.archivedAt
            ? new Date()
            : nextStatus !== ProjectStatus.ARCHIVED && data.status
              ? null
              : undefined,
      },
      include: {
        owner: { select: { id: true, email: true, role: true } },
        createdBy: { select: { id: true, email: true, role: true } },
        members: { select: { userId: true } },
      },
    });

    if (data.ownerId && data.ownerId !== existing.ownerId) {
      await this.prisma.projectMember.upsert({
        where: { projectId_userId: { projectId: id, userId: data.ownerId } },
        update: { role: "OWNER" },
        create: {
          projectId: id,
          userId: data.ownerId,
          role: "OWNER",
          addedById: currentUser.id,
        },
      });
    }

    if (statusChanged) {
      const recipients = updated.members
        .map((m) => m.userId)
        .filter((uid) => uid !== currentUser.id);
      if (recipients.length > 0) {
        await this.notificationService.notifyUsers(recipients, {
          type: "PROJECT_STATUS_CHANGED",
          category: NotificationCategory.PROJECT,
          title: "Project status updated",
          content: `Project "${updated.name}" (${updated.projectIdentifier}) is now ${updated.status}.`,
          link: `/projects/${updated.id}`,
        });
      }
    }

    return updated;
  }

  async addMembers(id: string, userIds: string[], currentUser: CurrentUser) {
    const project = await assertProjectManageAccess(this.prisma, id, currentUser);
    const validIds = await this.validateScopeUsers(userIds, currentUser);

    const existingMembers = await this.prisma.projectMember.findMany({
      where: { projectId: id },
      select: { userId: true },
    });
    const existingSet = new Set(existingMembers.map((m) => m.userId));
    const toAdd = validIds.filter((uid) => !existingSet.has(uid));

    if (toAdd.length > 0) {
      await this.prisma.projectMember.createMany({
        data: toAdd.map((userId) => ({
          projectId: id,
          userId,
          role: "MEMBER",
          addedById: currentUser.id,
        })),
        skipDuplicates: true,
      });

      const recipients = toAdd.filter((uid) => uid !== currentUser.id);
      if (recipients.length > 0) {
        await this.notificationService.notifyUsers(recipients, {
          type: "PROJECT_MEMBER_ADDED",
          category: NotificationCategory.PROJECT,
          title: "Added to project",
          content: `You were added to project "${project.name}" (${project.projectIdentifier}).`,
          link: `/projects/${project.id}`,
        });
      }
    }

    return this.findOne(id, currentUser);
  }

  async removeMember(id: string, userId: string, currentUser: CurrentUser) {
    const project = await assertProjectManageAccess(this.prisma, id, currentUser);
    if (project.ownerId === userId) {
      throw new BadRequestException("Cannot remove the project owner from members");
    }

    if (currentUser.role === Role.SUB_ADMIN) {
      const teamIds = await getSubAdminTeamIds(this.prisma, currentUser.id);
      if (!teamIds.has(userId)) {
        throw new ForbiddenException("Cannot remove members outside your team scope");
      }
    }

    await this.prisma.projectMember.deleteMany({
      where: { projectId: id, userId },
    });

    return { removed: true };
  }

  async remove(id: string, currentUser: CurrentUser) {
    await assertProjectManageAccess(this.prisma, id, currentUser);

    const taskCount = await this.prisma.task.count({ where: { projectId: id } });
    if (taskCount > 0) {
      throw new BadRequestException(
        "Cannot delete a project that has tasks. Archive the project or remove its tasks first.",
      );
    }

    await this.prisma.project.delete({ where: { id } });
    return { deleted: true };
  }
}
