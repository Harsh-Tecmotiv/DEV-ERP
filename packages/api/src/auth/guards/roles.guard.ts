import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from "@nestjs/common";
import { Role } from "@erp/shared";

export class RolesGuard implements CanActivate {
  constructor(private readonly requiredRoles: Role[] = []) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException("Not authenticated");
    }

    // Admin can access everything
    if (user.role === Role.ADMIN) {
      return true;
    }

    // If specific roles are required, check membership
    if (this.requiredRoles.length > 0) {
      if (!this.requiredRoles.includes(user.role)) {
        throw new ForbiddenException(
          `This action requires one of: ${this.requiredRoles.join(", ")}`,
        );
      }
    }

    return true;
  }
}
