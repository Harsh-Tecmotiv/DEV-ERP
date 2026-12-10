import { Body, Controller, Get, Patch } from "@nestjs/common";
import { notificationPreferencesSchema, Role } from "@erp/shared";
import { z } from "zod";
import { Auth } from "../common/decorators/auth.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ProfileService } from "./profile.service";

const updateProfileSchema = z.object({
  avatarUrl: z.string().url("Avatar must be a valid URL").nullable().optional(),
  notificationPreferences: notificationPreferencesSchema.optional(),
});

@Controller("profile")
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Get()
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async get(@CurrentUser() user: any) {
    return this.profileService.getProfile(user.id);
  }

  @Patch()
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async update(@CurrentUser() user: any, @Body() body: any) {
    const parsed = updateProfileSchema.parse(body);
    return this.profileService.updateProfile(user.id, parsed);
  }
}
