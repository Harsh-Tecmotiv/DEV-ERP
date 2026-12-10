import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prisma.module";
import { TasksModule } from "../tasks/tasks.module";
import { CalendarController } from "./calendar.controller";
import { CalendarService } from "./calendar.service";
import { CalendarEventsService } from "./calendar-events.service";

@Module({
  imports: [PrismaModule, TasksModule],
  controllers: [CalendarController],
  providers: [CalendarService, CalendarEventsService],
  exports: [CalendarService, CalendarEventsService],
})
export class CalendarModule {}
