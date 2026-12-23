import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { NotificationCategory, Role } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";
import { NotificationService } from "../notifications/notification.service";

interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

export interface CreateAnnouncementInput {
  title: string;
  description: string;
  audience?: string;
  priority?: string;
  publishAt?: string;
  expiresAt?: string | null;
}

@Injectable()
export class AnnouncementsService {
  private readonly logger = new Logger(AnnouncementsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationService: NotificationService,
  ) {}

  private async resolveRecipients(
    audience: string,
    createdById: string,
  ): Promise<string[]> {
    let ids: string[] = [];

    if (audience === "TEAM") {
      const team = await this.prisma.employeeProfile.findMany({
        where: { subAdminId: createdById },
        select: { userId: true },
      });
      ids = team.map((p) => p.userId);
    } else if (audience === "SUB_ADMINS") {
      const users = await this.prisma.user.findMany({
        where: { isActive: true, role: Role.SUB_ADMIN },
        select: { id: true },
      });
      ids = users.map((u) => u.id);
    } else if (audience === "EMPLOYEES") {
      const users = await this.prisma.user.findMany({
        where: { isActive: true, role: Role.EMPLOYEE },
        select: { id: true },
      });
      ids = users.map((u) => u.id);
    } else {
      const users = await this.prisma.user.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      ids = users.map((u) => u.id);
    }

    return [...new Set(ids)].filter((id) => id !== createdById);
  }

  private async notifyAudience(announcement: {
    id: string;
    title: string;
    description: string;
    audience: string;
    createdById: string;
  }) {
    const recipients = await this.resolveRecipients(
      announcement.audience,
      announcement.createdById,
    );
    for (const userId of recipients) {
      await this.notificationService.createNotification({
        userId,
        type: "ANNOUNCEMENT",
        category: NotificationCategory.ANNOUNCEMENT,
        title: announcement.title,
        content: announcement.description,
        link: "/announcements",
        dedupeKey: `ANNOUNCEMENT:${announcement.id}:${userId}`,
      });
    }
  }

  /** Scheduled posts that have come due. The dedupe key makes repeats harmless. */
  async notifyDueAnnouncements(now = new Date()) {
    const due = await this.prisma.announcement.findMany({
      where: {
        // A week of catch-up covers restarts without rescanning all history
        publishAt: { lte: now, gte: new Date(now.getTime() - 7 * 86400000) },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });
    for (const announcement of due) await this.notifyAudience(announcement);
  }

  private timer?: NodeJS.Timeout;

  onModuleInit() {
    const run = () =>
      void this.notifyDueAnnouncements().catch((err) =>
        this.logger.warn(`Announcement scan failed: ${err?.message ?? err}`),
      );
    run();
    this.timer = setInterval(run, 5 * 60 * 1000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async create(data: CreateAnnouncementInput, currentUser: CurrentUser) {
    // A Sub-Admin can only reach their own team.
    const audience =
      currentUser.role === Role.SUB_ADMIN ? "TEAM" : data.audience ?? "ALL";

    const announcement = await this.prisma.announcement.create({
      data: {
        title: data.title,
        description: data.description,
        audience,
        priority: data.priority ?? "NORMAL",
        publishAt: data.publishAt ? new Date(data.publishAt) : new Date(),
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        createdById: currentUser.id,
      },
    });

    if (announcement.publishAt <= new Date()) {
      await this.notifyAudience(announcement);
    }

    return announcement;
  }

  private async teamCondition(employeeId: string) {
    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId: employeeId },
      select: { subAdminId: true },
    });
    return profile?.subAdminId
      ? [{ audience: "TEAM", createdById: profile.subAdminId }]
      : [];
  }

  async findAll(currentUser: CurrentUser) {
    const now = new Date();

    const audienceConditions: any[] =
      currentUser.role === Role.ADMIN
        ? []
        : currentUser.role === Role.SUB_ADMIN
          ? [
              { audience: "ALL" },
              { audience: "SUB_ADMINS" },
              { audience: "TEAM", createdById: currentUser.id },
            ]
          : [
              { audience: "ALL" },
              { audience: "EMPLOYEES" },
              ...(await this.teamCondition(currentUser.id)),
            ];

    const and: any[] = [
      { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    ];
    if (audienceConditions.length > 0) {
      and.push({ OR: audienceConditions });
    }

    const announcements = await this.prisma.announcement.findMany({
      where: { publishAt: { lte: now }, AND: and },
      include: {
        createdBy: { select: { id: true, email: true, role: true } },
      },
      orderBy: { publishAt: "desc" },
    });

    return {
      announcements,
      canManage:
        currentUser.role === Role.ADMIN ||
        currentUser.role === Role.SUB_ADMIN,
    };
  }

  private async findOwned(id: string, currentUser: CurrentUser) {
    const existing = await this.prisma.announcement.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException("Announcement not found");
    if (
      currentUser.role !== Role.ADMIN &&
      existing.createdById !== currentUser.id
    ) {
      throw new ForbiddenException("You cannot manage this announcement");
    }
    return existing;
  }

  async update(
    id: string,
    data: Partial<CreateAnnouncementInput>,
    currentUser: CurrentUser,
  ) {
    await this.findOwned(id, currentUser);

    return this.prisma.announcement.update({
      where: { id },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.description !== undefined && {
          description: data.description,
        }),
        ...(data.priority !== undefined && { priority: data.priority }),
        ...(data.audience !== undefined &&
          currentUser.role === Role.ADMIN && { audience: data.audience }),
        ...(data.publishAt !== undefined && {
          publishAt: new Date(data.publishAt),
        }),
        ...(data.expiresAt !== undefined && {
          expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        }),
      },
    });
  }

  async remove(id: string, currentUser: CurrentUser) {
    await this.findOwned(id, currentUser);
    await this.prisma.announcement.delete({ where: { id } });
    return { removed: true };
  }
}
