import { PrismaService } from "../prisma/prisma.service";

interface Updater {
  update(id: string, data: any, user: any): Promise<unknown>;
}

/**
 * The calendar lists tasks and subtasks together, so pick the matching service.
 * Each enforces its own scope (employees may not reschedule work).
 */
export async function reschedule(
  { prisma, tasks, subtasks }: { prisma: PrismaService; tasks: Updater; subtasks: Updater },
  id: string,
  data: { startDate?: string | null; dueDate?: string | null },
  user: unknown,
) {
  const subtask = await prisma.subtask.findUnique({ where: { id }, select: { id: true } });
  return (subtask ? subtasks : tasks).update(id, data, user);
}
