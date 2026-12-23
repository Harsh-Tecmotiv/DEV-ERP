import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { EventCategory, EventVisibility, Role } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";

export interface EventUser {
  id: string;
  email: string;
  role: Role;
}

export interface CreateCalendarEventInput {
  title: string;
  description?: string | null;
  eventDate: string; // YYYY-MM-DD
  startTime?: string | null;
  endTime?: string | null;
  allDay?: boolean;
  category?: EventCategory;
  location?: string | null;
  visibility?: EventVisibility;
}

export interface UpdateCalendarEventInput {
  title?: string;
  description?: string | null;
  eventDate?: string;
  startTime?: string | null;
  endTime?: string | null;
  allDay?: boolean;
  category?: EventCategory;
  location?: string | null;
  visibility?: EventVisibility;
}

export interface EventRangeFilters {
  startDate: string;
  endDate: string;
}

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Parse `YYYY-MM-DD` into a UTC-midnight Date for PostgreSQL `@db.Date` without timezone drift. */
export function parseEventDateUtc(input: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
  if (!match) {
    throw new BadRequestException("Invalid eventDate format (expected YYYY-MM-DD)");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new BadRequestException("Invalid calendar date");
  }
  return date;
}

export function formatEventDateKey(date: Date | string): string {
  if (typeof date === "string") {
    return date.slice(0, 10);
  }
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class CalendarEventsService {
  constructor(private readonly prisma: PrismaService) {}

  private validateTimes(
    allDay: boolean,
    startTime?: string | null,
    endTime?: string | null,
  ) {
    if (allDay) return;
    if (startTime && !TIME_REGEX.test(startTime)) {
      throw new BadRequestException("Invalid startTime format (expected HH:mm)");
    }
    if (endTime && !TIME_REGEX.test(endTime)) {
      throw new BadRequestException("Invalid endTime format (expected HH:mm)");
    }
    if (startTime && endTime && startTime >= endTime) {
      throw new BadRequestException("startTime must be before endTime");
    }
  }

  private resolveVisibilityForUser(
    requested: EventVisibility | undefined,
    currentUser: EventUser,
  ): { visibility: EventVisibility; subAdminId: string | null } {
    const visibility = requested ?? EventVisibility.PERSONAL;

    if (currentUser.role === Role.EMPLOYEE) {
      if (visibility !== EventVisibility.PERSONAL) {
        throw new ForbiddenException("Employees can only create personal events");
      }
      return { visibility: EventVisibility.PERSONAL, subAdminId: null };
    }

    if (currentUser.role === Role.SUB_ADMIN) {
      if (visibility === EventVisibility.ORGANIZATION) {
        throw new ForbiddenException(
          "Sub-Admins cannot create organization-wide events",
        );
      }
      return {
        visibility,
        subAdminId: visibility === EventVisibility.TEAM ? currentUser.id : null,
      };
    }

    // An Admin has no team of their own, so nobody would see a TEAM event
    if (visibility === EventVisibility.TEAM) {
      throw new BadRequestException("Admins should use Organization visibility");
    }

    return { visibility, subAdminId: null };
  }

  private async canViewEvent(event: any, currentUser: EventUser): Promise<boolean> {
    if (event.createdById === currentUser.id) return true;
    if (event.visibility === EventVisibility.ORGANIZATION) return true;

    if (currentUser.role === Role.ADMIN) {
      return event.visibility !== EventVisibility.PERSONAL;
    }

    if (event.visibility === EventVisibility.TEAM) {
      if (currentUser.role === Role.SUB_ADMIN) {
        return event.subAdminId === currentUser.id;
      }
      const profile = await this.prisma.employeeProfile.findUnique({
        where: { userId: currentUser.id },
        select: { subAdminId: true },
      });
      return !!profile?.subAdminId && profile.subAdminId === event.subAdminId;
    }

    return false;
  }

  private canModifyEvent(event: any, currentUser: EventUser): boolean {
    if (event.createdById === currentUser.id) return true;
    if (currentUser.role === Role.ADMIN) {
      return event.visibility !== EventVisibility.PERSONAL;
    }
    if (currentUser.role === Role.SUB_ADMIN) {
      return (
        event.visibility === EventVisibility.TEAM &&
        event.subAdminId === currentUser.id
      );
    }
    return false;
  }

  private serialize(event: any, currentUser: EventUser) {
    const canModify = this.canModifyEvent(event, currentUser);
    return {
      id: event.id,
      title: event.title,
      description: event.description ?? null,
      eventDate: formatEventDateKey(event.eventDate),
      startTime: event.allDay ? null : (event.startTime ?? null),
      endTime: event.allDay ? null : (event.endTime ?? null),
      allDay: Boolean(event.allDay),
      category: event.category,
      location: event.location ?? null,
      visibility: event.visibility,
      subAdminId: event.subAdminId ?? null,
      createdById: event.createdById,
      createdBy: event.createdBy ?? null,
      createdAt: event.createdAt,
      updatedAt: event.updatedAt,
      canEdit: canModify,
      canDelete: canModify,
    };
  }

  async buildVisibilityWhere(currentUser: EventUser): Promise<any> {
    if (currentUser.role === Role.ADMIN) {
      return {
        OR: [
          { visibility: EventVisibility.ORGANIZATION },
          { visibility: EventVisibility.TEAM },
          { createdById: currentUser.id },
        ],
      };
    }

    if (currentUser.role === Role.SUB_ADMIN) {
      return {
        OR: [
          { visibility: EventVisibility.ORGANIZATION },
          {
            AND: [
              { visibility: EventVisibility.TEAM },
              { subAdminId: currentUser.id },
            ],
          },
          { createdById: currentUser.id },
        ],
      };
    }

    const profile = await this.prisma.employeeProfile.findUnique({
      where: { userId: currentUser.id },
      select: { subAdminId: true },
    });

    const orClauses: any[] = [
      { visibility: EventVisibility.ORGANIZATION },
      { createdById: currentUser.id },
    ];
    if (profile?.subAdminId) {
      orClauses.push({
        AND: [
          { visibility: EventVisibility.TEAM },
          { subAdminId: profile.subAdminId },
        ],
      });
    }
    return { OR: orClauses };
  }

  async createEvent(dto: CreateCalendarEventInput, currentUser: EventUser) {
    const title = dto.title?.trim();
    if (!title) {
      throw new BadRequestException("Event title is required");
    }

    const allDay = dto.allDay ?? (!dto.startTime && !dto.endTime);
    this.validateTimes(allDay, dto.startTime, dto.endTime);

    const { visibility, subAdminId } = this.resolveVisibilityForUser(
      dto.visibility,
      currentUser,
    );

    const created = await this.prisma.calendarEvent.create({
      data: {
        title,
        description: dto.description?.trim() || null,
        eventDate: parseEventDateUtc(dto.eventDate),
        startTime: allDay ? null : (dto.startTime ?? null),
        endTime: allDay ? null : (dto.endTime ?? null),
        allDay,
        category: dto.category ?? EventCategory.WORK,
        location: dto.location?.trim() || null,
        visibility,
        subAdminId,
        createdById: currentUser.id,
      },
      include: {
        createdBy: { select: { id: true, email: true, role: true } },
      },
    });

    return this.serialize(created, currentUser);
  }

  async getEvents(currentUser: EventUser, filters: EventRangeFilters) {
    const start = parseEventDateUtc(filters.startDate);
    const end = parseEventDateUtc(filters.endDate);
    if (start > end) {
      throw new BadRequestException("startDate must be on or before endDate");
    }

    const visibilityWhere = await this.buildVisibilityWhere(currentUser);
    const events = await this.prisma.calendarEvent.findMany({
      where: {
        AND: [
          visibilityWhere,
          { eventDate: { gte: start, lte: end } },
        ],
      },
      include: {
        createdBy: { select: { id: true, email: true, role: true } },
      },
      orderBy: [{ eventDate: "asc" }, { startTime: "asc" }, { createdAt: "asc" }],
    });

    return {
      events: events.map((e) => this.serialize(e, currentUser)),
    };
  }

  async getEventById(id: string, currentUser: EventUser) {
    const event = await this.prisma.calendarEvent.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, email: true, role: true } },
      },
    });

    if (!event) {
      throw new NotFoundException("Calendar event not found");
    }

    if (!(await this.canViewEvent(event, currentUser))) {
      throw new ForbiddenException("You do not have access to this event");
    }

    return this.serialize(event, currentUser);
  }

  async updateEvent(
    id: string,
    dto: UpdateCalendarEventInput,
    currentUser: EventUser,
  ) {
    const event = await this.prisma.calendarEvent.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, email: true, role: true } },
      },
    });

    if (!event) {
      throw new NotFoundException("Calendar event not found");
    }

    if (!this.canModifyEvent(event, currentUser)) {
      throw new ForbiddenException("You cannot edit this event");
    }

    const nextAllDay = dto.allDay ?? event.allDay;
    const nextStart =
      dto.startTime !== undefined ? dto.startTime : event.startTime;
    const nextEnd = dto.endTime !== undefined ? dto.endTime : event.endTime;
    this.validateTimes(nextAllDay, nextStart, nextEnd);

    let visibilityPatch: { visibility?: EventVisibility; subAdminId?: string | null } = {};
    if (dto.visibility !== undefined && dto.visibility !== event.visibility) {
      visibilityPatch = this.resolveVisibilityForUser(dto.visibility, currentUser);
    }

    const updated = await this.prisma.calendarEvent.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title.trim() }),
        ...(dto.description !== undefined && {
          description: dto.description?.trim() || null,
        }),
        ...(dto.eventDate !== undefined && {
          eventDate: parseEventDateUtc(dto.eventDate),
        }),
        allDay: nextAllDay,
        startTime: nextAllDay ? null : (nextStart ?? null),
        endTime: nextAllDay ? null : (nextEnd ?? null),
        ...(dto.category !== undefined && { category: dto.category }),
        ...(dto.location !== undefined && {
          location: dto.location?.trim() || null,
        }),
        ...visibilityPatch,
      },
      include: {
        createdBy: { select: { id: true, email: true, role: true } },
      },
    });

    return this.serialize(updated, currentUser);
  }

  async deleteEvent(id: string, currentUser: EventUser) {
    const event = await this.prisma.calendarEvent.findUnique({
      where: { id },
    });

    if (!event) {
      throw new NotFoundException("Calendar event not found");
    }

    if (!this.canModifyEvent(event, currentUser)) {
      throw new ForbiddenException("You cannot delete this event");
    }

    await this.prisma.calendarEvent.delete({ where: { id } });
    return { deleted: true, id };
  }
}
