import {
  Controller,
  Post,
  Patch,
  Get,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { AuthGuard } from "../auth/guards/auth.guard";
import { Role } from "@erp/shared";
import { TaskBlockerService } from "./task-blocker.service";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Auth } from "../common/decorators/auth.decorator";
import { z } from "zod";

const blockTaskSchema = z.object({
  reason: z.string().min(1, "Blocker reason is required"),
  blockedByPerson: z.string().min(1, "Blocked by person is required"),
  description: z.string().optional(),
});

@Controller("tasks")
export class TaskBlockerController {
  constructor(private readonly taskBlockerService: TaskBlockerService) {}

  @Post(":id/block")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async block(
    @Param("id") id: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    const data = blockTaskSchema.parse(body);
    return this.taskBlockerService.blockTask(id, data, user);
  }

  @Patch(":id/resolve-blocker")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async resolveBlocker(
    @Param("id") id: string,
    @CurrentUser() user: any,
  ) {
    return this.taskBlockerService.resolveBlocker(id, user.id);
  }

  @Get(":id/blocker-history")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async blockerHistory(@Param("id") id: string, @CurrentUser() user: any) {
    return this.taskBlockerService.getBlockerHistory(id, user);
  }
}
