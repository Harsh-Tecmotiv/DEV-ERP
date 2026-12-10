import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { configuration, validateConfig } from "./config/configuration";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./auth/auth.module";
import { UsersModule } from "./users/users.module";
import { TasksModule } from "./tasks/tasks.module";
import { DailyReportsModule } from "./daily-reports/daily-reports.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { NotificationModule } from "./notifications/notification.module";
import { CalendarModule } from "./calendar/calendar.module";
import { ReportsModule } from "./reports/reports.module";
import { AuditModule } from "./audit/audit.module";
import { ProfileModule } from "./profile/profile.module";
import { SettingsModule } from "./settings/settings.module";
import { AnnouncementsModule } from "./announcements/announcements.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateConfig,
      envFilePath: [".env"],
      expandVariables: true,
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    TasksModule,
    DailyReportsModule,
    DashboardModule,
    NotificationModule,
    CalendarModule,
    ReportsModule,
    AuditModule,
    ProfileModule,
    SettingsModule,
    AnnouncementsModule,
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
