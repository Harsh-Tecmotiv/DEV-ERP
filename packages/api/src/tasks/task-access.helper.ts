import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Role } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";

export interface TaskAccessUser {
  id: string;
  role: Role;
}

/**
 * Verifies that `currentUser` is allowed to access `task` (or fetches the task
 * by ID first) according to org hierarchy: Admin > Sub-Admin team > Assignee/Creator.
 */
export async function assertTaskAccess(
  prisma: PrismaService,
  taskOrId: string | { id: string; assigneeId: string; createdById: string; assignee?: { employeeProfile?: { subAdminId?: string | null; reportingManagerId?: string | null } | null } | null },
  currentUser: TaskAccessUser,
) {
  const task =
    typeof taskOrId === "string"
      ? await prisma.task.findUnique({
          where: { id: taskOrId },
          include: {
            assignee: {
              select: {
                id: true,
                employeeProfile: {
                  select: { subAdminId: true, reportingManagerId: true },
                },
              },
            },
          },
        })
      : taskOrId;

  if (!task) {
    throw new NotFoundException("Task not found");
  }

  if (currentUser.role === Role.ADMIN) return task;
  if (task.assigneeId === currentUser.id) return task;
  if (task.createdById === currentUser.id) return task;

  if (currentUser.role === Role.SUB_ADMIN) {
    const profile =
      task.assignee?.employeeProfile ??
      (await prisma.employeeProfile.findUnique({
        where: { userId: task.assigneeId },
        select: { subAdminId: true, reportingManagerId: true },
      }));
    if (
      profile?.subAdminId === currentUser.id ||
      profile?.reportingManagerId === currentUser.id
    ) {
      return task;
    }
  }

  if (currentUser.role === Role.EMPLOYEE && typeof prisma.subtask?.findFirst === "function") {
    const assignedSubtask = await prisma.subtask.findFirst({
      where: { taskId: task.id, assigneeId: currentUser.id },
      select: { id: true },
    });
    if (assignedSubtask) {
      return task;
    }
  }

  throw new ForbiddenException("You cannot access this task");
}
