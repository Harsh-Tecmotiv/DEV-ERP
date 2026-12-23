import { CallHandler, ExecutionContext } from "@nestjs/common";
import { lastValueFrom, of } from "rxjs";
import { AuditService } from "./audit.service";
import { AuditInterceptor } from "./audit.interceptor";

function contextFor(request: any): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

function handlerReturning(value: any): CallHandler {
  return { handle: () => of(value) };
}

describe("AuditInterceptor", () => {
  let auditService: AuditService;
  let interceptor: AuditInterceptor;

  beforeEach(() => {
    auditService = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;
    interceptor = new AuditInterceptor(auditService);
  });

  it("records a mutating request with actor, entity and sanitized payload", async () => {
    const request = {
      method: "PATCH",
      baseUrl: "/tasks",
      route: { path: "/:id" },
      params: { id: "abc" },
      user: { id: "u1" },
      body: { status: "COMPLETED", password: "secret" },
      ip: "127.0.0.1",
      headers: { "user-agent": "jest" },
    };

    await lastValueFrom(
      interceptor.intercept(contextFor(request), handlerReturning({ id: "abc" })),
    );

    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: "u1",
        action: "PATCH /tasks/:id",
        entityType: "Task",
        entityId: "abc",
        after: { status: "COMPLETED" },
      }),
    );
  });

  it("records login using the user id from the response", async () => {
    const request = {
      method: "POST",
      baseUrl: "/auth",
      route: { path: "/login" },
      params: {},
      body: { email: "e@x.test", password: "secret" },
      headers: {},
    };

    await lastValueFrom(
      interceptor.intercept(
        contextFor(request),
        handlerReturning({ user: { id: "u1" }, expiresAt: "x" }),
      ),
    );

    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: "u1", action: "POST /auth/login" }),
    );
  });

  it("ignores read-only requests", async () => {
    const request = {
      method: "GET",
      baseUrl: "/tasks",
      route: { path: "/:id" },
      params: { id: "abc" },
      user: { id: "u1" },
      body: {},
      headers: {},
    };

    await lastValueFrom(
      interceptor.intercept(contextFor(request), handlerReturning({})),
    );

    expect(auditService.record).not.toHaveBeenCalled();
  });

  it("does not fail the request when auditing fails", async () => {
    (auditService.record as jest.Mock).mockRejectedValue(new Error("db down"));
    const request = {
      method: "POST",
      baseUrl: "/tasks",
      route: { path: "/" },
      params: {},
      user: { id: "u1" },
      body: { title: "x" },
      headers: {},
    };

    await expect(
      lastValueFrom(
        interceptor.intercept(contextFor(request), handlerReturning({ id: "t1" })),
      ),
    ).resolves.toEqual({ id: "t1" });
  });

  it("names the entity from a full Nest route path", async () => {
    const record = jest.fn().mockResolvedValue({});
    await (new AuditInterceptor({ record } as any) as any).write(
      {
        method: "PATCH",
        baseUrl: "",
        route: { path: "/api/v1/users/:id" },
        params: { id: "u1" },
        user: { id: "a1" },
        headers: {},
      },
      {},
    );
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ entityType: "User" }));
  });
});
