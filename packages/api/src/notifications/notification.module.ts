import { Module } from "@nestjs/common";
import { NotificationService } from "./notification.service";
import { NotificationController } from "./notification.controller";
import { NotificationEventsService } from "./notification-events.service";
import { PushService } from "./push.service";
import { NotificationSchedulerService } from "./notification-scheduler.service";
import { EmailService } from "./email.service";
import { PrismaModule } from "../prisma/prisma.module";

@Module({
  imports: [PrismaModule],
  providers: [
    NotificationService,
    NotificationEventsService,
    PushService,
    NotificationSchedulerService,
    EmailService,
  ],
  controllers: [NotificationController],
  exports: [NotificationService, NotificationEventsService, PushService, EmailService],
})
export class NotificationModule {}
