import { applyDecorators, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../../auth/guards/auth.guard";
import { RolesGuard } from "../../auth/guards/roles.guard";
import { Role } from "@erp/shared";

export function Auth(...roles: Role[]) {
  return applyDecorators(UseGuards(AuthGuard), ...(roles.length ? [UseGuards(new RolesGuard(roles))] : []));
}
