import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Role } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";

export interface ProjectAccessUser {
  id: string;
  role: Role;
}

/**
 * Returns the set of user IDs managed by a Sub-Admin (plus themselves).
 */
export async function getSubAdminTeamIds(
  prisma: PrismaService,
  subAdminId: string,
): Promise<Set<string>> {
  const team = await prisma.employeeProfile.findMany({
    where: {
      OR: [{ subAdminId }, { reportingManagerId: subAdminId }],
    },
    select: { userId: true },
  });
  return new Set<string>([subAdminId, ...team.map((m) => m.userId)]);
}

/**
 * Verifies that `currentUser` can read `project` (Admin > Sub-Admin scope/owner/member > Employee member/assignee).
 */
export async function assertProjectAccess(
  prisma: PrismaService,
  projectId: string,
  currentUser: ProjectAccessUser,
) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      members: { select: { userId: true } },
    },
  });

  if (!project) {
    throw new NotFoundException("Project not found");
  }

  if (currentUser.role === Role.ADMIN) {
    return project;
  }

  const isMember = project.members.some((m) => m.userId === currentUser.id);
  if (
    project.ownerId === currentUser.id ||
    project.createdById === currentUser.id ||
    isMember
  ) {
    return project;
  }

  if (currentUser.role === Role.SUB_ADMIN) {
    const teamIds = await getSubAdminTeamIds(prisma, currentUser.id);
    const hasTeamMember = project.members.some((m) => teamIds.has(m.userId));
    if (hasTeamMember || teamIds.has(project.ownerId)) {
      return project;
    }
  }

  if (currentUser.role === Role.EMPLOYEE) {
    const hasTaskOrSubtask = await prisma.task.findFirst({
      where: {
        projectId,
        OR: [
          { assigneeId: currentUser.id },
          { subtasks: { some: { assigneeId: currentUser.id } } },
        ],
      },
      select: { id: true },
    });
    if (hasTaskOrSubtask) {
      return project;
    }
  }

  throw new ForbiddenException("You do not have access to this project");
}

/**
 * Verifies that `currentUser` is allowed to manage (edit/archive/manage members) `project`.
 */
export async function assertProjectManageAccess(
  prisma: PrismaService,
  projectId: string,
  currentUser: ProjectAccessUser,
) {
  if (currentUser.role === Role.EMPLOYEE) {
    throw new ForbiddenException("Employees cannot manage projects");
  }

  const project = await assertProjectAccess(prisma, projectId, currentUser);

  if (currentUser.role === Role.ADMIN) {
    return project;
  }

  if (
    project.ownerId === currentUser.id ||
    project.createdById === currentUser.id
  ) {
    return project;
  }

  throw new ForbiddenException(
    "Only the project owner or an Admin can manage this project",
  );
}
