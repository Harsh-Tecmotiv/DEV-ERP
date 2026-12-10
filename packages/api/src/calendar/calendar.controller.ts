import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
} from "@nestjs/common";
import { z } from "zod";
import { Role } from "@erp/shared";
import { Auth } from "../common/decorators/auth.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { TasksService } from "../tasks/tasks.service";
import { CalendarService } from "./calendar.service";

const scheduleSchema = z
  .object({
    startDate: z.string().datetime().optional().nullable(),
    dueDate: z.string().datetime().optional().nullable(),
  })
  .refine((value) => value.startDate !== undefined || value.dueDate !== undefined, {
    message: "Nothing to update",
  });

@Controller("calendar")
export class CalendarController {
  constructor(
    private readonly calendarService: CalendarService,
    private readonly tasksService: TasksService,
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

    // TasksService enforces scope and field permissions (employees may not
    // reschedule work) and notifies the assignee when the deadline changes.
    return this.tasksService.update(id, parsed, user);
  }
}
