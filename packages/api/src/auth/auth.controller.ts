import {
  Body,
  Controller,
  Post,
  Get,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
  Req,
  Res,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { AuthGuard } from "./guards/auth.guard";
import { RolesGuard } from "./guards/roles.guard";
import { Role, inviteUserSchema } from "@erp/shared";
import { AuthService } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { ChangePasswordDto } from "./dto/change-password.dto";
import { ForgotPasswordDto } from "./dto/forgot-password.dto";
import { ResetPasswordDto } from "./dto/reset-password.dto";
import { Response } from "express";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Auth } from "../common/decorators/auth.decorator";
import { AllowPasswordChange } from "../common/decorators/allow-password-change.decorator";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("login")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async login(
    @Body() loginDto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { token, user, expiresAt } = await this.authService.login(
      loginDto.email,
      loginDto.password,
    );

    response.cookie("session_token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: expiresAt.getTime() - Date.now(),
      path: "/",
    });

    return {
      success: true,
      data: {
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          mustChangePassword: user.mustChangePassword,
        },
      },
    };
  }

  @Post("logout")
  @AllowPasswordChange()
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  async logout(
    @Req() request: any,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = request.cookies?.["session_token"];
    if (token) {
      await this.authService.logout(token);
    }
    response.clearCookie("session_token", { path: "/", httpOnly: true, sameSite: "strict" });
    return { success: true, message: "Logged out" };
  }

  @Get("me")
  @AllowPasswordChange()
  @UseGuards(AuthGuard)
  async me(@CurrentUser() user: any) {
    return { success: true, data: { user } };
  }

  @Post("change-password")
  @AllowPasswordChange()
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  async changePassword(
    @CurrentUser() user: any,
    @Body() dto: ChangePasswordDto,
  ) {
    await this.authService.changePassword(user.id, dto.currentPassword, dto.newPassword);
    return { success: true, message: "Password changed" };
  }

  @Post("forgot-password")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.authService.forgotPassword(dto.email);
    // Always return success to prevent email enumeration
    return { success: true, message: "If an account exists, a reset link has been sent" };
  }

  @Post("reset-password")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.authService.resetPassword(dto.token, dto.newPassword);
    return { success: true, message: "Password has been reset" };
  }

  @Post("users/:id/temporary-password")
  @HttpCode(HttpStatus.OK)
  @Auth(Role.ADMIN)
  async temporaryPassword(@Param("id") id: string, @CurrentUser() user: any) {
    return { success: true, data: await this.authService.issueTemporaryPassword(id, user.id) };
  }

  @Post("invite")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(AuthGuard, new RolesGuard([Role.ADMIN]))
  async invite(@Body() body: any, @CurrentUser() user: any) {
    const dto = inviteUserSchema.parse(body);
    const invited = await this.authService.inviteUser(dto, user.id);
    return { success: true, data: invited };
  }
}
