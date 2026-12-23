import { describe, it, expect } from "vitest";
import {
  Role,
  Permission,
  ROLE_PERMISSIONS,
  loginSchema,
  inviteUserSchema,
  createTaskSchema,
  updateTaskSchema,
  toCalendarDate,
  todayIn,
  zonedDayStart,
  dateKey,
} from "./index";

describe("@erp/shared", () => {
  it("grants all permissions to ADMIN and restricts EMPLOYEE", () => {
    expect(ROLE_PERMISSIONS[Role.ADMIN]).toEqual(Object.values(Permission));
    expect(ROLE_PERMISSIONS[Role.EMPLOYEE]).not.toContain(Permission.USER_CREATE);
    expect(ROLE_PERMISSIONS[Role.SUB_ADMIN]).toContain(Permission.REPORTS_TEAM);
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

describe("calendar dates", () => {
  it("keeps the written day, whatever time or zone comes with it", () => {
    expect(toCalendarDate("2026-12-25")?.toISOString()).toBe("2026-12-25T00:00:00.000Z");
    expect(toCalendarDate("2026-12-25T23:30:00-05:00")?.toISOString()).toBe(
      "2026-12-25T00:00:00.000Z",
    );
    expect(toCalendarDate("2026-02-30")).toBeNull();
    expect(toCalendarDate("soon")).toBeNull();
  });

  it("takes today and the start of a day from the given time zone", () => {
    const now = new Date("2026-12-24T20:00:00Z");
    expect(dateKey(todayIn("Asia/Kolkata", now))).toBe("2026-12-25");
    expect(dateKey(todayIn("America/New_York", now))).toBe("2026-12-24");

    const day = new Date("2026-12-25T00:00:00Z");
    expect(zonedDayStart(day, "Asia/Kolkata").toISOString()).toBe("2026-12-24T18:30:00.000Z");
    expect(zonedDayStart(day, "America/New_York").toISOString()).toBe("2026-12-25T05:00:00.000Z");
    // Clocks jump forward in New York on 8 March 2026
    expect(zonedDayStart(new Date("2026-03-09T00:00:00Z"), "America/New_York").toISOString()).toBe(
      "2026-03-09T04:00:00.000Z",
    );
  });
});
