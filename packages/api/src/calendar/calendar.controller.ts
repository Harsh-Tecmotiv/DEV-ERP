import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { z } from "zod";
import { EventCategory, EventVisibility, Role, calendarDateSchema } from "@erp/shared";
import { Auth } from "../common/decorators/auth.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { TasksService } from "../tasks/tasks.service";
import { SubtasksService } from "../tasks/subtasks.service";
import { PrismaService } from "../prisma/prisma.service";
import { CalendarService } from "./calendar.service";
import { reschedule } from "./reschedule";
import { CalendarEventsService } from "./calendar-events.service";

const scheduleSchema = z
  .object({
    startDate: calendarDateSchema.optional().nullable(),
    dueDate: calendarDateSchema.optional().nullable(),
  })
  .refine((value) => value.startDate !== undefined || value.dueDate !== undefined, {
    message: "Nothing to update",
  });

const createEventSchema = z.object({
  title: z.string().min(1, "Event title is required").max(200),
  description: z.string().max(5000).optional().nullable(),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/, "Invalid eventDate"),
  startTime: z.string().optional().nullable(),
  endTime: z.string().optional().nullable(),
  allDay: z.boolean().optional(),
  category: z
    .enum([
      EventCategory.MEETING,
      EventCategory.DEADLINE,
      EventCategory.WORK,
      EventCategory.REMINDER,
      EventCategory.PERSONAL,
      EventCategory.OTHER,
    ])
    .optional(),
  location: z.string().max(300).optional().nullable(),
  visibility: z
    .enum([
      EventVisibility.PERSONAL,
      EventVisibility.TEAM,
      EventVisibility.ORGANIZATION,
    ])
    .optional(),
});

const updateEventSchema = createEventSchema.partial();

@Controller("calendar")
export class CalendarController {
  constructor(
    private readonly calendarService: CalendarService,
    private readonly calendarEventsService: CalendarEventsService,
    private readonly tasksService: TasksService,
    private readonly subtasksService: SubtasksService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async list(@CurrentUser() user: any, @Query() query: any) {
    return this.calendarService.getCalendar(user, {
      view: query.view,
      date: query.date,
      startDate: query.startDate,
      endDate: query.endDate,
      assigneeId: query.assigneeId,
      subAdminId: query.subAdminId,
      status: query.status,
      priority: query.priority,
    });
  }

  @Get("workload")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async workload(@CurrentUser() user: any, @Query() query: any) {
    return this.calendarService.getWorkload(user, {
      startDate: query.startDate,
      endDate: query.endDate,
      assigneeId: query.assigneeId,
      subAdminId: query.subAdminId,
    });
  }

  @Patch("tasks/:id/schedule")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async schedule(
    @Param("id") id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const parsed = scheduleSchema.parse(body);

    if (
      parsed.startDate &&
      parsed.dueDate &&
      new Date(parsed.startDate) > new Date(parsed.dueDate)
    ) {
      throw new BadRequestException("startDate must be before dueDate");
    }

    return reschedule(
      { prisma: this.prisma, tasks: this.tasksService, subtasks: this.subtasksService },
      id,
      parsed,
      user,
    );
  }

  @Post("events")
  @HttpCode(HttpStatus.CREATED)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async createEvent(@Body() body: any, @CurrentUser() user: any) {
    const parsed = createEventSchema.parse(body);
    return this.calendarEventsService.createEvent(parsed, user);
  }

  @Get("events")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async listEvents(
    @CurrentUser() user: any,
    @Query("startDate") startDate: string,
    @Query("endDate") endDate: string,
  ) {
    if (!startDate || !endDate) {
      throw new BadRequestException("startDate and endDate are required");
    }
    return this.calendarEventsService.getEvents(user, { startDate, endDate });
  }

  @Get("events/:id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async getEvent(@Param("id") id: string, @CurrentUser() user: any) {
    return this.calendarEventsService.getEventById(id, user);
  }

  @Patch("events/:id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async updateEvent(
    @Param("id") id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const parsed = updateEventSchema.parse(body);
    return this.calendarEventsService.updateEvent(id, parsed, user);
  }

  @Delete("events/:id")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async deleteEvent(@Param("id") id: string, @CurrentUser() user: any) {
    return this.calendarEventsService.deleteEvent(id, user);
  }
}
