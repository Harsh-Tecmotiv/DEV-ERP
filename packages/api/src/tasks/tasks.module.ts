import { Module } from "@nestjs/common";
import { TasksController } from "./tasks.controller";
import { TasksService } from "./tasks.service";
import { TaskBlockerController } from "./task-blocker.controller";
import { TaskBlockerService } from "./task-blocker.service";
import { TaskCommentController } from "./task-comment.controller";
import { TaskCommentService } from "./task-comment.service";
import { TaskAttachmentController } from "./task-attachment.controller";
import { TaskAttachmentService } from "./task-attachment.service";
import { PrismaModule } from "../prisma/prisma.module";
import { NotificationModule } from "../notifications/notification.module";

@Module({
  imports: [PrismaModule, NotificationModule],
  controllers: [
    TasksController,
    TaskBlockerController,
    TaskCommentController,
    TaskAttachmentController,
  ],
  providers: [
    TasksService,
    TaskBlockerService,
    TaskCommentService,
    TaskAttachmentService,
  ],
  exports: [TasksService, TaskBlockerService, TaskCommentService],
})
export class TasksModule {}
