import {
  Injectable,
  UnauthorizedException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
  Logger,
  Optional,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { EmailService } from "../notifications/email.service";
import * as argon2 from "argon2";
import { Role } from "@erp/shared";

export interface InviteUserData {
  email: string;
  role: Role;
  department?: string;
  reportingManagerId?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly emailService?: EmailService,
  ) {}

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });

    if (!user || !user.isActive) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const passwordValid = await argon2.verify(user.passwordHash, password);
    if (!passwordValid) {
      throw new UnauthorizedException("Invalid email or password");
    }

    // Revoke all existing sessions for this user (single session per user)
    await this.prisma.session.deleteMany({ where: { userId: user.id } });

    const token = this.generateToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await this.prisma.session.create({
      data: { token, userId: user.id, expiresAt },
    });

    // Update last login
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return { token, user, expiresAt };
  }

  async logout(token: string) {
    await this.prisma.session.delete({ where: { token } }).catch(() => {
      // Session may already be deleted
    });
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });

    if (!user) {
      throw new NotFoundException("User not found");
    }

    const passwordValid = await argon2.verify(user.passwordHash, currentPassword);
    if (!passwordValid) {
      throw new UnauthorizedException("Current password is incorrect");
    }

    const passwordHash = await argon2.hash(newPassword);

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    // Revoke all sessions so user must re-login with new password
    await this.prisma.session.deleteMany({ where: { userId } });
  }

  async forgotPassword(email: string) {
    const trimmedEmail = email.trim();
    const user =
      (await this.prisma.user.findUnique({ where: { email: trimmedEmail } })) ??
      (trimmedEmail.toLowerCase() !== trimmedEmail
        ? await this.prisma.user.findUnique({ where: { email: trimmedEmail.toLowerCase() } })
        : null);

    if (!user) {
      throw new NotFoundException("User with this email does not exist");
    }

    if (!user.isActive) {
      throw new BadRequestException("This account is deactivated. Please contact your administrator.");
    }

    const recipientEmail = user.email;

    // Invalidate any existing unused reset tokens for this user
    await this.prisma.passwordResetToken.updateMany({
      where: { userId: user.id, used: false },
      data: { used: true },
    });

    const token = this.generateToken();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    await this.prisma.passwordResetToken.create({
      data: { token, userId: user.id, expiresAt },
    });

    const appUrl = (process.env.APP_URL ?? "http://localhost:5173").replace(/\/+$/, "");
    const resetLink = `${appUrl}/reset-password?token=${token}`;
    const resetHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #111827;">
        <h2 style="margin: 0 0 12px; font-size: 18px;">ERP Personnel — Password Reset</h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.5;">A password reset was requested for your account.</p>
        <p style="margin: 0 0 20px;">
          <a href="${resetLink}" style="display: inline-block; background-color: #2563eb; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 10px 18px; border-radius: 6px;">Reset Password</a>
        </p>
        <p style="margin: 0 0 12px; font-size: 13px; color: #4b5563; word-break: break-all;">
          Or click/copy this link: <a href="${resetLink}" style="color: #2563eb;">${resetLink}</a>
        </p>
        <p style="margin: 0; font-size: 12px; color: #6b7280;">This link expires in 15 minutes.</p>
      </div>
    `.trim();

    if (this.emailService) {
      // Send in background so slow/blocked SMTP never leaves the HTTP request pending
      void this.emailService
        .sendNotification(
          recipientEmail,
          "ERP Personnel — Password Reset",
          `A password reset was requested for your account.\n\nReset link: ${resetLink}\n\nThis link expires in 15 minutes.`,
          resetHtml,
        )
        .catch((err) => {
          this.logger.warn(`Failed to send password reset email to ${recipientEmail}: ${err?.message ?? err}`);
        });
    } else if (process.env.NODE_ENV !== "production") {
      this.logger.log(`Password reset token for ${recipientEmail}: ${token}`);
    }
  }

  async resetPassword(token: string, newPassword: string) {
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { token },
    });

    if (!resetToken || resetToken.used) {
      throw new UnauthorizedException("Invalid or expired reset token");
    }

    if (resetToken.expiresAt < new Date()) {
      throw new UnauthorizedException("Reset token has expired");
    }

    const user = await this.prisma.user.findUnique({
      where: { id: resetToken.userId },
    });

    if (!user || !user.isActive) {
      throw new NotFoundException("User not found");
    }

    const passwordHash = await argon2.hash(newPassword);

    // Update password and mark token as used in a transaction
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: resetToken.id },
        data: { used: true },
      }),
    ]);

    // Revoke all sessions
    await this.prisma.session.deleteMany({ where: { userId: user.id } });
  }

  async inviteUser(data: InviteUserData, invitedById: string) {
    const invitedBy = await this.prisma.user.findUnique({
      where: { id: invitedById },
    });

    if (!invitedBy || invitedBy.role !== Role.ADMIN) {
      throw new ForbiddenException("Only Admins can invite users");
    }

    const existing = await this.prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      throw new ConflictException("A user with this email already exists");
    }

    const defaultPassword = this.generateTemporaryPassword();
    const passwordHash = await argon2.hash(defaultPassword);

    // Determine reporting manager and sub-admin assignment
    let reportingManagerId: string = invitedById;
    let subAdminId: string | null = null;

    if (data.reportingManagerId) {
      const manager = await this.prisma.user.findUnique({
        where: { id: data.reportingManagerId },
        select: { id: true, role: true },
      });
      if (manager) {
        reportingManagerId = manager.id;
        if (data.role === Role.EMPLOYEE && manager.role === Role.SUB_ADMIN) {
          subAdminId = manager.id;
        }
      }
    }

    const user = await this.prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: data.email,
          passwordHash,
          role: data.role,
          isActive: true,
          invitedById,
        },
      });

      await tx.employeeProfile.create({
        data: {
          userId: createdUser.id,
          employeeId: this.generateEmployeeId(),
          department: data.department,
          subAdminId,
          reportingManagerId,
        },
      });

      return createdUser;
    });

    if (this.emailService) {
      const appUrl = process.env.APP_URL ?? "http://localhost:5173";
      await this.emailService
        .sendNotification(
          data.email,
          "ERP Personnel — Account Created",
          `Your ERP Personnel account has been created.\n\nLogin URL: ${appUrl}/login\nEmail: ${data.email}\nTemporary Password: ${defaultPassword}\n\nPlease change your password after logging in.`,
        )
        .catch((err) => {
          this.logger.warn(`Failed to send invite email to ${data.email}: ${err?.message ?? err}`);
        });
    } else if (process.env.NODE_ENV !== "production") {
      this.logger.log(`Temporary password for ${data.email}: ${defaultPassword}`);
    }

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      temporaryPassword: defaultPassword,
    };
  }

  private generateToken(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return Buffer.from(bytes).toString("hex");
  }

  private generateTemporaryPassword(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
    let result = "";
    for (let i = 0; i < 14; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  }

  private generateEmployeeId(): string {
    return `EMP-${Math.floor(1000 + Math.random() * 9000)}`;
  }
}
