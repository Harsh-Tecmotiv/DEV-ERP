import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Role, ROLE_PERMISSIONS, Permission } from "@erp/shared";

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

  static requiresPermission(permission: Permission) {
    return (context: ExecutionContext): boolean => {
      const request = context.switchToHttp().getRequest();
      const user = request.user as { role?: Role } | undefined;

      if (!user) {
        throw new ForbiddenException("Not authenticated");
      }

      const rolePermissions = ROLE_PERMISSIONS[(user.role ?? Role.EMPLOYEE) as Role] ?? [];
      if (!rolePermissions.includes(permission)) {
        throw new ForbiddenException(
          `Insufficient permissions: ${permission} required`,
        );
      }

      return true;
    };
  }
}
