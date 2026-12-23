import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from "@nestjs/common";
import { z } from "zod";
import { Role } from "@erp/shared";
import { Auth } from "../common/decorators/auth.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { AnnouncementsService } from "./announcements.service";

const announcementSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().min(1),
  // TEAM is set by the service for Sub-Admins; an Admin has no team.
  audience: z.enum(["ALL", "SUB_ADMINS", "EMPLOYEES"]).optional(),
  priority: z.enum(["LOW", "NORMAL", "HIGH"]).optional(),
  publishAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime().optional().nullable(),
});

const updateAnnouncementSchema = announcementSchema.partial();

@Controller("announcements")
export class AnnouncementsController {
  constructor(private readonly announcementsService: AnnouncementsService) {}

  @Get()
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async list(@CurrentUser() user: any) {
    return this.announcementsService.findAll(user);
  }

  @Post()
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async create(@CurrentUser() user: any, @Body() body: any) {
    const parsed = announcementSchema.parse(body);
    return this.announcementsService.create(parsed, user);
  }

  @Patch(":id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async update(
    @Param("id") id: string,
    @CurrentUser() user: any,
    @Body() body: any,
  ) {
    const parsed = updateAnnouncementSchema.parse(body);
    return this.announcementsService.update(id, parsed, user);
  }

  @Delete(":id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async remove(@Param("id") id: string, @CurrentUser() user: any) {
    return this.announcementsService.remove(id, user);
  }
}
