import {
  Controller,
  Get,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { AuthGuard } from "../auth/guards/auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Role } from "@erp/shared";
import { DashboardService } from "./dashboard.service";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Auth } from "../common/decorators/auth.decorator";

@Controller("dashboard")
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get("admin")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN)
  async getAdminStats(@CurrentUser() user: any) {
    return this.dashboardService.getAdminStats();
  }

  @Get("sub-admin")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN)
  async getSubAdminStats(@CurrentUser() user: any) {
    // Sub-Admins see their own team; Admins see... we'll default to their id if Sub-Admin
    const subAdminId =
      user.role === Role.SUB_ADMIN ? user.id : undefined;
    if (!subAdminId && user.role === Role.SUB_ADMIN) {
      throw new Error("Sub-Admin ID missing");
    }
    // For Admin, we could accept a query param subAdminId; for now require Sub-Admin scope
    return this.dashboardService.getSubAdminStats(subAdminId || user.id);
  }

  @Get("employee")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN, Role.SUB_ADMIN, Role.EMPLOYEE)
  async getEmployeeStats(@CurrentUser() user: any) {
    // Employees see their own stats; Admins/Sub-Admins can query by userId
    const employeeId =
      user.role === Role.EMPLOYEE ? user.id : user.id;
    return this.dashboardService.getEmployeeStats(employeeId);
  }
}
