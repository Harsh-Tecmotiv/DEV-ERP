import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
  ForbiddenException,
  Logger,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PrismaService } from "../../prisma/prisma.service";
import { Role } from "@erp/shared";
import { ALLOW_PASSWORD_CHANGE } from "../../common/decorators/allow-password-change.decorator";

@Injectable()
export class AuthGuard {
  private readonly logger = new Logger(AuthGuard.name);

  constructor(private readonly prisma: PrismaService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    // Extract session token from cookie
    const token = request.cookies?.["session_token"];
    if (!token) {
      throw new UnauthorizedException("Authentication required");
    }

    // Look up session
    const session = await this.prisma.session.findUnique({
      where: { token },
      include: { user: true },
    });

    if (!session) {
      throw new UnauthorizedException("Invalid or expired session");
    }

    // Check expiry
    if (session.expiresAt < new Date()) {
      await this.prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      throw new UnauthorizedException("Session expired");
    }

    // Check user is active
    if (!session.user.isActive) {
      await this.prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      throw new UnauthorizedException("Account deactivated");
    }

    if (
      session.user.mustChangePassword &&
      !this.reflector.getAllAndOverride(ALLOW_PASSWORD_CHANGE, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      throw new ForbiddenException({
        error: "PASSWORD_CHANGE_REQUIRED",
        message: "Change your temporary password first",
      });
    }

    // Attach user to request
    request.user = {
      id: session.user.id,
      email: session.user.email,
      role: session.user.role,
      isActive: session.user.isActive,
      mustChangePassword: session.user.mustChangePassword,
    };

    return true;
  }
}
