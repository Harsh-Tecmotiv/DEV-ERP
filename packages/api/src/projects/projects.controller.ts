import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  Role,
  createProjectSchema,
  updateProjectSchema,
} from "@erp/shared";
import { z } from "zod";
import { Auth } from "../common/decorators/auth.decorator";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ProjectsService } from "./projects.service";

const addMembersSchema = z.object({
  userIds: z.array(z.string().uuid()).min(1, "Select at least one member"),
});

@Controller("projects")
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async list(@CurrentUser() user: any, @Query() query: any) {
    return this.projectsService.findAll(user, {
      status: query.status,
      priority: query.priority,
      search: query.search,
      page: query.page ? Number(query.page) : 1,
      limit: query.limit ? Number(query.limit) : 20,
    });
  }

  @Get(":id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async getOne(@Param("id") id: string, @CurrentUser() user: any) {
    return this.projectsService.findOne(id, user);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async create(@Body() body: any, @CurrentUser() user: any) {
    const parsed = createProjectSchema.parse(body);
    return this.projectsService.create(parsed, user);
  }

  @Patch(":id")
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async update(@Param("id") id: string, @Body() body: any, @CurrentUser() user: any) {
    const parsed = updateProjectSchema.parse(body);
    return this.projectsService.update(id, parsed, user);
  }

  @Post(":id/members")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async addMembers(@Param("id") id: string, @Body() body: any, @CurrentUser() user: any) {
    const parsed = addMembersSchema.parse(body);
    return this.projectsService.addMembers(id, parsed.userIds, user);
  }

  @Delete(":id/members/:userId")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async removeMember(
    @Param("id") id: string,
    @Param("userId") userId: string,
    @CurrentUser() user: any,
  ) {
    return this.projectsService.removeMember(id, userId, user);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async remove(@Param("id") id: string, @CurrentUser() user: any) {
    return this.projectsService.remove(id, user);
  }
}
