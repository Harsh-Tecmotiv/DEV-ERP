import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "./notification.service";
import {
  addDays,
  dateKey,
  NotificationCategory,
  ProjectStatus,
  TaskStatus,
} from "@erp/shared";
import { orgClock } from "../common/org-time";

const CHECK_INTERVAL_MS = 60 * 60 * 1000;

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
    const scan = () =>
      void this.checkApproachingDeadlines().catch((err) =>
        this.logger.warn(`Deadline scan failed: ${err?.message ?? err}`),
      );
    // Scan at startup too: a restart must not delay short-notice reminders.
    scan();
    this.timer = setInterval(scan, CHECK_INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Reminds about unfinished tasks and subtasks due today or tomorrow. */
  async checkApproachingDeadlines(
    now: Date = new Date(),
  ): Promise<{ notified: number; skipped: number }> {
    if (this.running) return { notified: 0, skipped: 0 };
    this.running = true;

    try {
      const { today } = await orgClock(this.prisma, now);
      const due = { gte: today, lte: addDays(today, 1) };
      const open = { not: TaskStatus.COMPLETED };
      const liveProject = { status: { not: ProjectStatus.ARCHIVED } };
      const assignee = {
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
      };

      const [tasks, subtasks] = await Promise.all([
        this.prisma.task.findMany({
          where: {
            status: open,
            project: liveProject,
            assignee: { isActive: true },
            dueDate: due,
          },
          include: { assignee },
        }),
        this.prisma.subtask.findMany({
          where: {
            status: open,
            task: { project: liveProject },
            assignee: { isActive: true },
            dueDate: due,
          },
          include: { assignee },
        }),
      ]);

      const items = [
        ...tasks.map((t) => ({
          ...t,
          kind: "TASK",
          label: "Task",
          identifier: t.taskIdentifier,
          taskId: t.id,
        })),
        ...subtasks.map((s) => ({
          ...s,
          kind: "SUBTASK",
          label: "Subtask",
          identifier: s.subtaskIdentifier,
        })),
      ];

      let notified = 0;
      let skipped = 0;

      for (const item of items) {
        const recipients = new Set<string>();
        if (item.assigneeId) recipients.add(item.assigneeId);
        const profile = item.assignee?.employeeProfile;
        if (profile?.reportingManagerId && profile.reportingManager?.isActive !== false) {
          recipients.add(profile.reportingManagerId);
        }
        if (profile?.subAdminId && profile.subAdmin?.isActive !== false) {
          recipients.add(profile.subAdminId);
        }
        const dueDay = dateKey(item.dueDate!);

        for (const userId of recipients) {
          const result = await this.notificationService.createNotification({
            userId,
            type: "TASK_DUE_SOON",
            category: NotificationCategory.TASK,
            title: `${item.label} deadline approaching`,
            content: `${item.label} "${item.title}" (${item.identifier}) is due ${dueDay}.`,
            link: `/tasks/${item.taskId}`,
            // One reminder per person for each deadline, however often we scan.
            dedupeKey: `${item.kind}_DUE:${item.id}:${dueDay}:${userId}`,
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
