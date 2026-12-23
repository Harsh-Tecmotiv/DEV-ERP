import { SetMetadata } from "@nestjs/common";

export const ALLOW_PASSWORD_CHANGE = "allowPasswordChange";

/** Still reachable while the user has to replace a temporary password. */
export const AllowPasswordChange = () => SetMetadata(ALLOW_PASSWORD_CHANGE, true);
