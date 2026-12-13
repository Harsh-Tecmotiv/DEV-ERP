import { Module } from "@nestjs/common";
import { TasksController } from "./tasks.controller";
import { TasksService } from "./tasks.service";
import { TaskBlockerController } from "./task-blocker.controller";
import { TaskBlockerService } from "./task-blocker.service";
import { TaskCommentController } from "./task-comment.controller";
import { TaskCommentService } from "./task-comment.service";
import { TaskAttachmentController } from "./task-attachment.controller";
import { TaskAttachmentService } from "./task-attachment.service";
import { SubtasksController } from "./subtasks.controller";
import { SubtasksService } from "./subtasks.service";
import { PrismaModule } from "../prisma/prisma.module";
import { NotificationModule } from "../notifications/notification.module";
import { WorkloadModule } from "../workload/workload.module";

@Module({
  imports: [PrismaModule, NotificationModule, WorkloadModule],
  controllers: [
    TasksController,
    SubtasksController,
    TaskBlockerController,
    TaskCommentController,
    TaskAttachmentController,
  ],
  providers: [
    TasksService,
    SubtasksService,
    TaskBlockerService,
    TaskCommentService,
    TaskAttachmentService,
  ],
  exports: [TasksService, SubtasksService, TaskBlockerService, TaskCommentService],
})
export class TasksModule {}
