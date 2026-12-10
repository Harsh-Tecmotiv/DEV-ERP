import { Body, Controller, Get, Patch } from "@nestjs/common";
import { z } from "zod";
import { Role } from "@erp/shared";
import { Auth } from "../common/decorators/auth.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { SettingsService } from "./settings.service";

const updateSettingsSchema = z.object({
  values: z.record(z.string(), z.unknown()),
});

@Controller("settings")
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @Auth(Role.ADMIN)
  async getAll() {
    return this.settingsService.getAll();
  }

  @Patch()
  @Auth(Role.ADMIN)
  async update(@CurrentUser() user: any, @Body() body: any) {
    const parsed = updateSettingsSchema.parse(body);
    return this.settingsService.update(parsed.values, user.id);
  }
}
