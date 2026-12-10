import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { AuthGuard } from "../auth/guards/auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Role } from "@erp/shared";
import { UsersService } from "./users.service";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Auth } from "../common/decorators/auth.decorator";
import { updateUserSchema, inviteUserSchema } from "@erp/shared";

@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async list(@CurrentUser() user: any, @Query() query: any) {
    return this.usersService.findAll(user, {
      role: query.role,
      isActive: query.isActive === "true" ? true : query.isActive === "false" ? false : undefined,
      search: query.search,
      page: query.page ? Number(query.page) : 1,
      limit: query.limit ? Number(query.limit) : 20,
    });
  }

  @Get(":id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async getOne(@Param("id") id: string, @CurrentUser() user: any) {
    return this.usersService.findOne(id, user);
  }

  @Patch(":id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async update(@Param("id") id: string, @Body() body: any, @CurrentUser() user: any) {
    const parsed = updateUserSchema.parse(body);
    return this.usersService.updateUser(id, parsed, user);
  }

  @Patch(":id/activate")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN)
  async activate(@Param("id") id: string, @CurrentUser() user: any) {
    return this.usersService.activateUser(id, user);
  }

  @Patch(":id/deactivate")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN)
  async deactivate(@Param("id") id: string, @CurrentUser() user: any) {
    return this.usersService.deactivateUser(id, user);
  }

  @Post("invite")
  @HttpCode(HttpStatus.CREATED)
  @Auth(Role.ADMIN)
  async invite(@Body() body: any, @CurrentUser() user: any) {
    const parsed = inviteUserSchema.parse(body);
    // Note: invite logic is in AuthService.inviteUser; delegate here for clarity
    throw new Error("Use /auth/invite for invitations");
  }
}
