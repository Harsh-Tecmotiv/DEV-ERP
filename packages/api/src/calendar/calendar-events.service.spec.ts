import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { EventCategory, EventVisibility, Role } from "@erp/shared";
import { PrismaService } from "../prisma/prisma.service";
import { mockPrismaService } from "../__mocks__/prisma.mock";
import {
  CalendarEventsService,
  parseEventDateUtc,
} from "./calendar-events.service";

describe("CalendarEventsService", () => {
  let service: CalendarEventsService;
  let prisma: typeof mockPrismaService;

  const admin = { id: "admin-1", email: "admin@erp.test", role: Role.ADMIN };
  const subAdmin = { id: "sub-1", email: "sub@erp.test", role: Role.SUB_ADMIN };
  const employee = { id: "emp-1", email: "emp@erp.test", role: Role.EMPLOYEE };
  const otherEmployee = {
    id: "emp-2",
    email: "emp2@erp.test",
    role: Role.EMPLOYEE,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma = mockPrismaService;
    prisma.employeeProfile.findUnique.mockResolvedValue(null);
    service = new CalendarEventsService(prisma as unknown as PrismaService);
  });

  it("parses YYYY-MM-DD at UTC midnight without timezone shift", () => {
    const d = parseEventDateUtc("2026-12-10");
    expect(d.toISOString()).toBe("2026-12-10T00:00:00.000Z");
  });

  it("creates an all-day personal event with title and description", async () => {
    prisma.calendarEvent.create.mockImplementation(({ data }: any) => ({
      id: "ev-1",
      ...data,
      createdBy: employee,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const result = await service.createEvent(
      {
        title: "Sprint Planning",
        description: "Plan sprint backlog items",
        eventDate: "2026-12-15",
      },
      employee,
    );

    expect(result.eventDate).toBe("2026-12-15");
    expect(result.allDay).toBe(true);
    expect(result.visibility).toBe(EventVisibility.PERSONAL);
    expect(result.description).toBe("Plan sprint backlog items");
  });

  it("rejects invalid start/end time ordering", async () => {
    await expect(
      service.createEvent(
        {
          title: "Standup",
          eventDate: "2026-12-15",
          allDay: false,
          startTime: "14:00",
          endTime: "13:00",
        },
        employee,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it("forbids employees from creating TEAM or ORGANIZATION events", async () => {
    await expect(
      service.createEvent(
        {
          title: "All Hands",
          eventDate: "2026-12-15",
          visibility: EventVisibility.ORGANIZATION,
        },
        employee,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it("forbids Sub-Admins from creating ORGANIZATION events but allows TEAM events", async () => {
    await expect(
      service.createEvent(
        {
          title: "Company Holiday",
          eventDate: "2026-12-25",
          visibility: EventVisibility.ORGANIZATION,
        },
        subAdmin,
      ),
    ).rejects.toThrow(ForbiddenException);

    prisma.calendarEvent.create.mockImplementation(({ data }: any) => ({
      id: "ev-team",
      ...data,
      createdBy: subAdmin,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const created = await service.createEvent(
      {
        title: "Team Sync",
        eventDate: "2026-12-16",
        visibility: EventVisibility.TEAM,
        category: EventCategory.MEETING,
      },
      subAdmin,
    );
    expect(created.visibility).toBe(EventVisibility.TEAM);
    expect(created.subAdminId).toBe("sub-1");
  });

  it("blocks an employee from viewing another employee's personal event", async () => {
    prisma.calendarEvent.findUnique.mockResolvedValue({
      id: "ev-private",
      title: "1:1 Notes",
      eventDate: new Date("2026-12-15T00:00:00.000Z"),
      allDay: true,
      category: EventCategory.PERSONAL,
      visibility: EventVisibility.PERSONAL,
      createdById: employee.id,
      createdBy: employee,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      service.getEventById("ev-private", otherEmployee),
    ).rejects.toThrow(ForbiddenException);
  });

  it("allows an employee on the same team to view a TEAM event", async () => {
    prisma.employeeProfile.findUnique.mockResolvedValue({ subAdminId: "sub-1" });
    prisma.calendarEvent.findUnique.mockResolvedValue({
      id: "ev-team",
      title: "Team Retro",
      description: "Full retro notes",
      eventDate: new Date("2026-12-18T00:00:00.000Z"),
      allDay: false,
      startTime: "10:00",
      endTime: "11:00",
      category: EventCategory.MEETING,
      visibility: EventVisibility.TEAM,
      subAdminId: "sub-1",
      createdById: subAdmin.id,
      createdBy: subAdmin,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const ev = await service.getEventById("ev-team", employee);
    expect(ev.title).toBe("Team Retro");
    expect(ev.canEdit).toBe(false);
    expect(ev.canDelete).toBe(false);
  });

  it("forbids unauthorized update and delete attempts", async () => {
    prisma.calendarEvent.findUnique.mockResolvedValue({
      id: "ev-org",
      title: "Release Day",
      eventDate: new Date("2026-12-20T00:00:00.000Z"),
      allDay: true,
      category: EventCategory.DEADLINE,
      visibility: EventVisibility.ORGANIZATION,
      createdById: admin.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      service.updateEvent("ev-org", { title: "Hacked" }, employee),
    ).rejects.toThrow(ForbiddenException);

    await expect(service.deleteEvent("ev-org", employee)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it("updates and deletes an authorized event", async () => {
    prisma.calendarEvent.findUnique.mockResolvedValue({
      id: "ev-1",
      title: "Old Title",
      description: "Old desc",
      eventDate: new Date("2026-12-15T00:00:00.000Z"),
      allDay: true,
      startTime: null,
      endTime: null,
      category: EventCategory.WORK,
      location: null,
      visibility: EventVisibility.PERSONAL,
      subAdminId: null,
      createdById: employee.id,
      createdBy: employee,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    prisma.calendarEvent.update.mockImplementation(({ data }: any) => ({
      id: "ev-1",
      eventDate: data.eventDate ?? new Date("2026-12-15T00:00:00.000Z"),
      ...data,
      visibility: EventVisibility.PERSONAL,
      createdById: employee.id,
      createdBy: employee,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const updated = await service.updateEvent(
      "ev-1",
      { title: "New Title", location: "Room 4B" },
      employee,
    );
    expect(updated.title).toBe("New Title");
    expect(updated.location).toBe("Room 4B");

    prisma.calendarEvent.delete.mockResolvedValue({ id: "ev-1" });
    const deleted = await service.deleteEvent("ev-1", employee);
    expect(deleted).toEqual({ deleted: true, id: "ev-1" });
  });

  it("throws NotFoundException when event does not exist", async () => {
    prisma.calendarEvent.findUnique.mockResolvedValue(null);
    await expect(service.getEventById("missing", admin)).rejects.toThrow(
      NotFoundException,
    );
  });
});
