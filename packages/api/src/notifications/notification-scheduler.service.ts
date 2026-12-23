import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "./notification.service";
import { NotificationCategory, ProjectStatus, TaskStatus } from "@erp/shared";

const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const DUE_SOON_WINDOW_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class NotificationSchedulerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationSchedulerService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.checkApproachingDeadlines().catch((err) =>
        this.logger.warn(`Deadline scan failed: ${err?.message ?? err}`),
      );
    }, CHECK_INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async checkApproachingDeadlines(
    now: Date = new Date(),
  ): Promise<{ notified: number; skipped: number }> {
    if (this.running) return { notified: 0, skipped: 0 };
    this.running = true;

    try {
      const tasks = await this.prisma.task.findMany({
        where: {
          status: { not: TaskStatus.COMPLETED },
          project: { status: { not: ProjectStatus.ARCHIVED } },
          assignee: { isActive: true },
          dueDate: {
            gte: now,
            lte: new Date(now.getTime() + DUE_SOON_WINDOW_MS),
          },
        },
        include: {
          assignee: {
            select: {
              id: true,
              email: true,
              employeeProfile: {
                include: {
                  reportingManager: { select: { isActive: true } },
                  subAdmin: { select: { isActive: true } },
                },
              },
            },
          },
        },
      });

      const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
        2,
        "0",
      )}-${String(now.getDate()).padStart(2, "0")}`;

      let notified = 0;
      let skipped = 0;

      for (const task of tasks) {
        const recipients = new Set<string>();
        if (task.assigneeId) recipients.add(task.assigneeId);
        const profile = task.assignee?.employeeProfile;
        if (profile?.reportingManagerId && profile.reportingManager?.isActive !== false) {
          recipients.add(profile.reportingManagerId);
        }
        if (profile?.subAdminId && profile.subAdmin?.isActive !== false) {
          recipients.add(profile.subAdminId);
        }

        for (const userId of recipients) {
          const result = await this.notificationService.createNotification({
            userId,
            type: "TASK_DUE_SOON",
            category: NotificationCategory.TASK,
            title: "Task deadline approaching",
            content: `Task "${task.title}" (${task.taskIdentifier}) is due ${task.dueDate?.toLocaleString()}.`,
            link: `/tasks/${task.id}`,
            // Per user, so one scan notifies every recipient exactly once.
            dedupeKey: `TASK_DUE:${task.id}:${day}:${userId}`,
          });
          if (result) notified++;
          else skipped++;
        }
      }

      return { notified, skipped };
    } finally {
      this.running = false;
    }
  }
}
