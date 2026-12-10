import { describe, it, expect } from "vitest";
import {
  Role,
  Permission,
  ROLE_PERMISSIONS,
  loginSchema,
  inviteUserSchema,
  createTaskSchema,
  updateTaskSchema,
} from "./index";

describe("@erp/shared", () => {
  it("grants all permissions to ADMIN and restricts EMPLOYEE", () => {
    expect(ROLE_PERMISSIONS[Role.ADMIN]).toEqual(Object.values(Permission));
    expect(ROLE_PERMISSIONS[Role.EMPLOYEE]).not.toContain(Permission.USER_CREATE);
    expect(ROLE_PERMISSIONS[Role.SUB_ADMIN]).toContain(Permission.REVIEW_REPORT);
  });

  it("validates loginSchema", () => {
    expect(
      loginSchema.safeParse({ email: "admin@erp.test", password: "password123" }).success,
    ).toBe(true);
    expect(
      loginSchema.safeParse({ email: "not-an-email", password: "short" }).success,
    ).toBe(false);
  });

  it("rejects ADMIN role in inviteUserSchema", () => {
    expect(
      inviteUserSchema.safeParse({ email: "user@erp.test", role: Role.ADMIN }).success,
    ).toBe(false);
    expect(
      inviteUserSchema.safeParse({ email: "sub@erp.test", role: Role.SUB_ADMIN }).success,
    ).toBe(true);
  });

  it("validates createTaskSchema and updateTaskSchema", () => {
    const uuid = "11111111-1111-1111-1111-111111111111";
    expect(
      createTaskSchema.safeParse({ title: "Fix bug", assigneeId: uuid }).success,
    ).toBe(true);
    expect(
      updateTaskSchema.safeParse({ status: "BLOCKED" }).success,
    ).toBe(true);
  });
});
