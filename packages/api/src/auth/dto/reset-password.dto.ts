import { IsString, MaxLength, MinLength } from "class-validator";

export class ResetPasswordDto {
  @IsString()
  @MinLength(1, { message: "Reset token is required" })
  token!: string;

  @IsString()
  @MinLength(8, { message: "New password must be at least 8 characters" })
  @MaxLength(128)
  newPassword!: string;
}
