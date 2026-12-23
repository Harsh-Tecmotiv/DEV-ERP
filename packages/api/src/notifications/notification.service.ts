import { ForbiddenException,
  Injectable,
  NotFoundException, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { EmailService } from "./email.service";
import { NotificationEventsService } from "./notification-events.service";
import { PushService } from "./push.service";
import { NotificationCategory, Role } from "@erp/shared";

export interface CreateNotificationInput {
  userId: string;
  type: string;
  title: string;
  content: string;
  category?: NotificationCategory | string;
  link?: string;
  dedupeKey?: string;
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly events: NotificationEventsService,
    private readonly pushService: PushService,
  ) {}

  async createNotification(data: CreateNotificationInput) {
    let notification;
    try {
      notification = await this.prisma.notification.create({
        data: {
          userId: data.userId,
          type: data.type,
          category: data.category ?? NotificationCategory.SYSTEM,
          title: data.title,
          content: data.content,
          link: data.link ?? null,
          dedupeKey: data.dedupeKey ?? null,
          read: false,
        },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              role: true,
              notificationPreferences: true,
            },
          },
        },
      });
    } catch (err: any) {
      // The unique dedupeKey means this event was already delivered.
      if (err?.code === "P2002" && data.dedupeKey) {
        return null;
      }
      throw err;
    }

    // Per-user preferences: unset means deliver. In-app persistence always
    // happens; the preference only controls the fan-out.
    const preferences = ((notification.user as any)?.notificationPreferences ??
      {}) as { email?: boolean; inApp?: boolean; push?: boolean };

    // Realtime in-app delivery.
    if (preferences.inApp !== false) {
      this.events.publish(data.userId, {
        type: "notification",
        data: notification,
      });
    }

    // Browser push and email are best-effort side effects: the row is already
    // persisted, so a slow or failing delivery must not fail the request.
    if (preferences.push !== false) {
      void this.pushService
        .sendToUser(data.userId, {
          title: notification.title,
          body: notification.content,
          url: notification.link ?? undefined,
          tag: notification.dedupeKey ?? undefined,
          category: notification.category,
        })
        .catch((err: any) =>
          this.logger.warn(
            `Push notification failed for user ${data.userId}: ${err?.message ?? err}`,
          ),
        );
    }

    const email = notification.user?.email;
    if (email && preferences.email !== false) {
      void this.emailService
        .sendNotification(email, notification.title, notification.content)
        .catch((err: any) =>
          this.logger.warn(
            `Email notification failed for user ${data.userId}: ${err?.message ?? err}`,
          ),
        );
    }

    return notification;
  }

  /**
   * Create the same notification for many recipients. Dedupe keys are scoped
   * per recipient, deliveries run with bounded concurrency, and one failure
   * never stops the rest.
   */
  async notifyUsers(
    userIds: string[],
    data: Omit<CreateNotificationInput, "userId">,
  ): Promise<number> {
    const unique = [...new Set(userIds.filter(Boolean))];
    const CONCURRENCY = 5;
    let created = 0;

    for (let i = 0; i < unique.length; i += CONCURRENCY) {
      const chunk = unique.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(
        chunk.map((userId) =>
          this.createNotification({
            ...data,
            userId,
            // The unique key is global, so scope it to the recipient.
            dedupeKey: data.dedupeKey
              ? `${data.dedupeKey}:${userId}`
              : undefined,
          }),
        ),
      );

      for (const result of results) {
        if (result.status === "fulfilled") {
          if (result.value) created++;
        } else {
          this.logger.warn(
            `Notification delivery failed: ${
              result.reason?.message ?? result.reason
            }`,
          );
        }
      }
    }

    return created;
  }

  /** Who should hear about an employee's daily report. */
  async getReportRecipients(employeeId: string): Promise<string[]> {
    const [profile, admins] = await Promise.all([
      this.prisma.employeeProfile.findUnique({
        where: { userId: employeeId },
      }),
      this.prisma.user.findMany({
        where: { role: Role.ADMIN, isActive: true },
        select: { id: true },
      }),
    ]);

    const ids = new Set<string>();
    if (profile?.reportingManagerId) ids.add(profile.reportingManagerId);
    if (profile?.subAdminId) ids.add(profile.subAdminId);
    for (const admin of admins) ids.add(admin.id);
    ids.delete(employeeId);
    return [...ids];
  }

  /** The direct managers of an employee (Sub-Admin and/or reporting manager). */
  async getManagerIdsForEmployee(employeeId: string): Promise<string[]> {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId: employeeId },
    });
    const ids = new Set<string>();
    if (profile?.reportingManagerId) ids.add(profile.reportingManagerId);
    if (profile?.subAdminId) ids.add(profile.subAdminId);
    ids.delete(employeeId);
    return [...ids];
  }

  async getAdminIds(): Promise<string[]> {
    const admins = await this.prisma.user.findMany({
      where: { role: Role.ADMIN, isActive: true },
      select: { id: true },
    });
    return admins.map((a) => a.id);
  }

  async getNotifications(
    userId: string,
    params?: { page?: number; limit?: number; category?: string },
  ) {
    const page = params?.page ?? 1;
    const limit = params?.limit ?? 20;

    const where: any = { userId };
    if (params?.category) where.category = params.category;

    const [notifications, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
    ]);

    return {
      notifications,
      total,
      page,
      limit,
    };
  }

  async markAsRead(notificationId: string, userId: string) {
    const notification = await this.prisma.notification.findUnique({
      where: { id: notificationId },
    });

    if (!notification) {
      throw new NotFoundException("Notification not found");
    }

    if (notification.userId !== userId) {
      throw new ForbiddenException("You cannot mark this notification as read");
    }

    const updated = await this.prisma.notification.update({
      where: { id: notificationId },
      data: { read: true },
    });

    const count = await this.prisma.notification.count({
      where: { userId, read: false },
    });
    this.events.publishUnread(userId, count ?? 0);

    return updated;
  }

  async markAllAsRead(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });

    this.events.publishUnread(userId, 0);

    return { count: result.count };
  }

  async getUnreadCount(userId: string) {
    const count = await this.prisma.notification.count({
      where: { userId, read: false },
    });

    return { count };
  }
}
