import { randomInt } from "crypto";
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "../notifications/notification.service";
import { Role, NotificationCategory } from "@erp/shared";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

interface UserFilters {
  role?: Role;
  isActive?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  async findAll(currentUser: CurrentUser, filters: UserFilters = {}) {
    this.validateScope(currentUser);

    const where: any = {};

    // Apply organizational scope based on role
    const scopeOr =
      currentUser.role === Role.SUB_ADMIN
        ? [
            { id: currentUser.id },
            { employeeProfile: { is: { subAdminId: currentUser.id } } },
            { employeeProfile: { is: { reportingManagerId: currentUser.id } } },
          ]
        : null;

    if (currentUser.role === Role.EMPLOYEE) {
      where.id = currentUser.id;
    }

    if (filters.role) where.role = filters.role;
    if (filters.isActive !== undefined) where.isActive = filters.isActive;

    const searchOr = filters.search
      ? [
          { email: { contains: filters.search, mode: "insensitive" } },
          { employeeProfile: { is: { employeeId: { contains: filters.search, mode: "insensitive" } } } },
          { employeeProfile: { is: { department: { contains: filters.search, mode: "insensitive" } } } },
        ]
      : null;

    if (scopeOr && searchOr) {
      where.AND = [{ OR: scopeOr }, { OR: searchOr }];
    } else if (scopeOr) {
      where.OR = scopeOr;
    } else if (searchOr) {
      where.OR = searchOr;
    }

    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        include: {
          employeeProfile: true,
          invitedBy: { select: { id: true, email: true, role: true } },
          _count: { select: { assignedTasks: true, dailyReports: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: ((filters.page ?? 1) - 1) * (filters.limit ?? 20),
        take: filters.limit ?? 20,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      users: users.map((u) => this.sanitizeUser(u)),
      total,
      page: filters.page ?? 1,
      limit: filters.limit ?? 20,
    };
  }

  async findOne(id: string, currentUser: CurrentUser) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        employeeProfile: {
          include: {
            reportingManager: { select: { id: true, email: true, role: true } },
            subAdmin: { select: { id: true, email: true, role: true } },
          },
        },
        invitedBy: { select: { id: true, email: true, role: true } },
      },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    this.checkAccess(currentUser, user);

    return this.sanitizeUser(user);
  }

  async updateUser(id: string, data: any, currentUser: CurrentUser) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { employeeProfile: true },
    });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    this.checkAccess(currentUser, user);

    // Prevent non-Admins from modifying Admin accounts
    if (currentUser.role !== Role.ADMIN && user.role === Role.ADMIN) {
      throw new ForbiddenException("Cannot modify Admin accounts");
    }

    // Prevent role changes to/from ADMIN by non-Admins
    if (data.role !== undefined) {
      if (currentUser.role !== Role.ADMIN) {
        throw new ForbiddenException("Only Admins can change roles");
      }
      if (data.role === Role.ADMIN && user.role !== Role.ADMIN) {
        throw new ForbiddenException("Cannot promote a user to Admin");
      }
    }

    // Changing these would let a Sub-Admin take over or lock out an account
    if (
      currentUser.role !== Role.ADMIN &&
      (data.email !== undefined || data.isActive !== undefined)
    ) {
      throw new ForbiddenException("Only Admins can change email or account status");
    }

    // An Admin locking or demoting themselves can leave no Admin at all
    if (
      user.id === currentUser.id &&
      (data.isActive === false || (data.role !== undefined && data.role !== user.role))
    ) {
      throw new BadRequestException("You cannot deactivate or demote your own account");
    }

    if (data.email) data = { ...data, email: data.email.trim().toLowerCase() };

    // Prevent email conflict
    if (data.email && data.email !== user.email) {
      const existing = await this.prisma.user.findUnique({ where: { email: data.email } });
      if (existing) {
        throw new ConflictException("Email already in use");
      }
    }

    const updateData: any = {};
    if (data.email !== undefined) updateData.email = data.email;
    if (data.role !== undefined) updateData.role = data.role;
    if (data.isActive !== undefined) updateData.isActive = data.isActive;
    if (data.isActive === false) {
      await this.prisma.session.deleteMany({ where: { userId: id } });
    }

    // Handle manager reassignment or department update within transaction
    if (
      data.reportingManagerId !== undefined ||
      data.subAdminId !== undefined ||
      data.department !== undefined
    ) {
      if (data.reportingManagerId !== undefined || data.subAdminId !== undefined) {
        this.validateManagerAssignment(currentUser, user, data.reportingManagerId, data.subAdminId);
        await this.assertValidManager(id, data.reportingManagerId, [Role.ADMIN, Role.SUB_ADMIN]);
        await this.assertValidManager(id, data.subAdminId, [Role.SUB_ADMIN]);
      }

      const result = await this.prisma.$transaction(async (tx) => {
        const updatedUser = await tx.user.update({
          where: { id },
          data: updateData,
        });

        if (user.employeeProfile) {
          await tx.employeeProfile.update({
            where: { userId: id },
            data: {
              ...(data.reportingManagerId !== undefined && {
                reportingManagerId: data.reportingManagerId,
              }),
              ...(data.subAdminId !== undefined && {
                subAdminId: data.subAdminId,
              }),
              ...(data.department !== undefined && {
                department: data.department,
              }),
            },
          });
        } else {
          await tx.employeeProfile.create({
            data: {
              userId: id,
              employeeId: this.generateEmployeeId(),
              department: data.department ?? undefined,
              reportingManagerId: data.reportingManagerId ?? invitedManagerId(currentUser, user),
              subAdminId: data.subAdminId ?? null,
            },
          });
        }

        return this.sanitizeUser(
          await tx.user.findUnique({
            where: { id },
            include: {
              employeeProfile: {
                include: {
                  reportingManager: { select: { id: true, email: true, role: true } },
                  subAdmin: { select: { id: true, email: true, role: true } },
                },
              },
            },
          }),
        );
      });

      const recipients = new Set<string>([id]);
      if (data.reportingManagerId) recipients.add(data.reportingManagerId);
      if (data.subAdminId) recipients.add(data.subAdminId);
      recipients.delete(currentUser.id);

      if (recipients.size > 0) {
        await this.notificationService.notifyUsers([...recipients], {
          type: "REPORTING_MANAGER_CHANGED",
          category: NotificationCategory.ACCOUNT,
          title: "Reporting manager updated",
          content: "A reporting manager change was made for your account.",
          link: "/dashboard",
        });
      }

      return result;
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: updateData,
      include: { employeeProfile: true },
    });

    return this.sanitizeUser(updated);
  }

  async deactivateUser(id: string, currentUser: CurrentUser) {
    const user = await this.prisma.user.findUnique({ where: { id } });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    if (currentUser.role !== Role.ADMIN) {
      throw new ForbiddenException("Only Admins can deactivate accounts");
    }

    if (user.role === Role.ADMIN && user.id === currentUser.id) {
      throw new BadRequestException("Cannot deactivate your own Admin account");
    }

    // Revoke all sessions
    await this.prisma.session.deleteMany({ where: { userId: id } });

    const updated = await this.prisma.user.update({
      where: { id },
      data: { isActive: false },
    });

    if (
      typeof this.prisma.task?.count === "function" &&
      typeof this.prisma.subtask?.count === "function"
    ) {
      const [openTasks, openSubtasks] = await Promise.all([
        this.prisma.task.count({
          where: { assigneeId: id, status: { not: "COMPLETED" } },
        }),
        this.prisma.subtask.count({
          where: { assigneeId: id, status: { not: "COMPLETED" } },
        }),
      ]);
      if (openTasks > 0 || openSubtasks > 0) {
        const managers = await this.notificationService.getManagerIdsForEmployee(id);
        const recipients = [...new Set([currentUser.id, ...managers])];
        if (recipients.length > 0) {
          await this.notificationService.notifyUsers(recipients, {
            type: "USER_DEACTIVATED_OPEN_WORK",
            category: NotificationCategory.ACCOUNT,
            title: "Deactivated user has open work",
            content: `${user.email} was deactivated while still assigned ${openTasks} open task(s) and ${openSubtasks} open subtask(s). Please reassign them.`,
            link: "/tasks",
          });
        }
      }
    }

    return this.sanitizeUser(updated);
  }

  async activateUser(id: string, currentUser: CurrentUser) {
    const user = await this.prisma.user.findUnique({ where: { id } });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    if (currentUser.role !== Role.ADMIN) {
      throw new ForbiddenException("Only Admins can activate accounts");
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: { isActive: true },
    });

    return this.sanitizeUser(updated);
  }

  /* ---------- private helpers ---------- */

  private validateScope(currentUser: CurrentUser) {
    if (!currentUser.isActive) {
      throw new ForbiddenException("Account deactivated");
    }
  }

  private checkAccess(currentUser: CurrentUser, target: any) {
    // Admin can see anyone
    if (currentUser.role === Role.ADMIN) return;

    // Users can always see themselves
    if (currentUser.id === target.id) return;

    // Sub-Admin can see their assigned employees
    if (currentUser.role === Role.SUB_ADMIN) {
      const isTeamMember =
        target.employeeProfile?.subAdminId === currentUser.id ||
        target.employeeProfile?.reportingManagerId === currentUser.id;
      if (isTeamMember) return;
    }

    throw new ForbiddenException("You cannot access this user's information");
  }

  private validateManagerAssignment(
    currentUser: CurrentUser,
    target: any,
    reportingManagerId?: string,
    subAdminId?: string | null,
  ) {
    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.SUB_ADMIN) {
      throw new ForbiddenException("Insufficient permissions to assign manager");
    }

    // Sub-Admin can only assign employees to themselves as reporting manager
    if (currentUser.role === Role.SUB_ADMIN) {
      if (
        (reportingManagerId && reportingManagerId !== currentUser.id) ||
        (subAdminId && subAdminId !== currentUser.id)
      ) {
        throw new ForbiddenException("Sub-Admins can only assign employees to themselves");
      }
    }
  }

  private async assertValidManager(
    userId: string,
    managerId: string | null | undefined,
    roles: Role[],
  ) {
    if (!managerId) return;
    const manager = await this.prisma.user.findUnique({ where: { id: managerId } });
    if (
      managerId === userId ||
      !manager?.isActive ||
      !roles.includes(manager.role as Role)
    ) {
      throw new BadRequestException("Choose an active manager with a suitable role");
    }
  }

  private sanitizeUser(user: any) {
    const { passwordHash, ...rest } = user;
    return rest;
  }

  private generateEmployeeId(): string {
    return `EMP-${randomInt(100000, 1000000)}`;
  }
}

function invitedManagerId(currentUser: CurrentUser, target: any): string {
  // Default: employee is managed by the current user (Admin or Sub-Admin)
  return currentUser.id;
}
