import { Module } from "@nestjs/common";
import { DailyReportsController } from "./daily-reports.controller";
import { DailyReportsService } from "./daily-reports.service";
import { PrismaModule } from "../prisma/prisma.module";
import { NotificationModule } from "../notifications/notification.module";

@Module({
  imports: [PrismaModule, NotificationModule],
  controllers: [DailyReportsController],
  providers: [DailyReportsService],
  exports: [DailyReportsService],
})
export class DailyReportsModule {}
