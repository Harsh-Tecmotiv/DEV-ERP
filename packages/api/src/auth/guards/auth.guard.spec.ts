import { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PrismaService } from "../../prisma/prisma.service";
import { AllowPasswordChange } from "../../common/decorators/allow-password-change.decorator";
import { AuthGuard } from "./auth.guard";

class Routes {
  tasks() {}
  @AllowPasswordChange()
  changePassword() {}
}

describe("AuthGuard with a temporary password", () => {
  const prisma = {
    session: {
      findUnique: jest.fn().mockResolvedValue({
        id: "s1",
        expiresAt: new Date(Date.now() + 60_000),
        user: { id: "u1", isActive: true, role: "EMPLOYEE", mustChangePassword: true },
      }),
    },
  };
  const guard = new AuthGuard(prisma as unknown as PrismaService, new Reflector());

  const context = (handler: () => void) =>
    ({
      getHandler: () => handler,
      getClass: () => Routes,
      switchToHttp: () => ({ getRequest: () => ({ cookies: { session_token: "t" } }) }),
    }) as unknown as ExecutionContext;

  it("blocks ordinary routes until the password is changed", async () => {
    await expect(guard.canActivate(context(Routes.prototype.tasks))).rejects.toMatchObject({
      response: { error: "PASSWORD_CHANGE_REQUIRED" },
    });
  });

  it("lets the user change it", async () => {
    await expect(guard.canActivate(context(Routes.prototype.changePassword))).resolves.toBe(true);
  });
});
